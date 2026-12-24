import { mkdtempDisposableSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { Effect, Layer } from "effect"
import { expect, test } from "vite-plus/test"
import {
  Algorithm,
  AlgorithmError,
  Bm25Algorithm,
  Storage,
  createMemory,
  recall,
  remember,
} from "@aura-memory/service-memory"
import { sqliteStorage } from "@aura-memory/infra-storage-node"

const namespace = "lab"
const request = { namespace, query: "x y", at: 5.5, limit: 2 }
const original = { namespace, id: "a", content: "x" }
const storageError = { _tag: "StorageError" }
const directory = () => mkdtempDisposableSync(join(tmpdir(), "aura sqlite "))
function open(path: string, pushdown = true) {
  const client = createMemory(Layer.merge(sqliteStorage(path, { pushdown }), Bm25Algorithm))
  return { ...client, [Symbol.asyncDispose]: client.close }
}

test("restart preserves partitions, fields, and duplicate refusal in either mode", async () => {
  using dir = directory()
  const path = join(dir.path, "memory.db")
  const other = { namespace: "lab\0'", id: "a", content: "x\0y 🌌", validFrom: 5.5, validUntil: 6 }
  {
    await using writer = open(path, false)
    expect(await writer.remember(original)).toEqual(original)
    await writer.remember(other)
  }
  for (const mode of [true, false]) {
    await using reader = open(path, mode)
    await expect(reader.remember({ ...original, content: "other" })).rejects.toMatchObject(
      storageError,
    )
    expect((await reader.recall(request)).map((h) => h.record)).toEqual([original])
    expect(
      (await reader.recall({ ...request, namespace: other.namespace })).map((h) => h.record),
    ).toEqual([other])
    expect(await reader.recall({ ...request, query: "other" })).toEqual([])
  }
})

test("a failed COMMIT rolls back both rows and postings, and the connection recovers", async () => {
  using dir = directory()
  const path = join(dir.path, "fault.db")
  {
    await using memory = open(path)
    await memory.remember(original)
    using db = new DatabaseSync(path)
    db.exec(`
      CREATE TABLE faults (parent INTEGER REFERENCES records(rowid_key) DEFERRABLE INITIALLY DEFERRED);
      CREATE TRIGGER fail_commit AFTER INSERT ON records BEGIN
        INSERT INTO faults VALUES (-1);
      END;
    `)
    await expect(memory.remember({ ...original, id: "b", content: "ghost" })).rejects.toMatchObject(
      storageError,
    )
    expect(db.prepare("SELECT count(*) AS n FROM records").get()?.n).toBe(1)
    expect(db.prepare("SELECT count(*) AS n FROM terms").get()?.n).toBe(1)
    db.exec("DROP TRIGGER fail_commit")
    await memory.remember({ ...original, id: "b", content: "y" })
  }
  await using memory = open(path)
  expect(await memory.recall({ ...request, query: "ghost" })).toEqual([])
  expect((await memory.recall(request)).map((h) => h.record.id)).toEqual(["a", "b"])
})

test("visible corpus statistics and limits exclude other partitions, expired and future rows", async () => {
  await using memory = open(":memory:")
  await memory.remember({ ...original, id: "b", content: "y" })
  await memory.remember(original)
  const clean = await memory.recall(request)
  expect(clean.map((h) => [h.record.id, h.score])).toEqual([
    ["a", 1e-6],
    ["b", 1e-6],
  ])
  await memory.remember({ ...original, namespace: "other" })
  await memory.remember({ ...original, id: "0", validUntil: 5.5 })
  await memory.remember({ ...original, id: "1", validFrom: 6 })
  expect(await memory.recall(request)).toEqual(clean)
  expect(await memory.recall({ ...request, limit: 1 })).toEqual(clean.slice(0, 1))
  expect((await memory.recall({ ...request, at: 5, limit: 3 })).map((h) => h.record.id)).toEqual([
    "b",
    "0",
    "a",
  ])
  expect((await memory.recall({ ...request, at: 6, limit: 3 })).map((h) => h.record.id)).toEqual([
    "b",
    "1",
    "a",
  ])
  expect(await memory.recall(request)).toEqual(clean)
})

test("literal complete words, duplicate-free OR, diacritics, quotes and operator names", async () => {
  await using memory = open(":memory:")
  await memory.remember({ ...original, content: "ERR_AUTH_431 今天吃苹果 café" })
  await memory.remember({ ...original, id: "b", content: "OR" })
  const hits = (query: string) => memory.recall({ ...request, query })
  for (const query of ["431", "苹果", "cafe", '"" ^*()!-', "NEAR(a b)"])
    expect(await hits(query)).toEqual([])
  for (const query of ["err_auth_431", "CAFÉ", "今天吃苹果", 'ERR_AUTH_431" * )']) {
    expect((await hits(query)).map((h) => h.record.id)).toEqual(["a"])
  }
  const both = await hits("or café")
  expect(both.map((h) => h.record.id)).toEqual(["b", "a"])
  expect(await hits('café" OR OR (')).toEqual(both)
})

test("empty pages and query faults never invoke read or rank, even for capsules", async () => {
  using dir = directory()
  const path = join(dir.path, "fault.db")
  const failRank = Layer.effect(
    Algorithm,
    Effect.map(Algorithm, (algorithm) =>
      Algorithm.of({
        ...algorithm,
        rank: () => Effect.fail(new AlgorithmError({ reason: "rank called" })),
      }),
    ),
  ).pipe(Layer.provide(Bm25Algorithm))
  const client = createMemory(Layer.merge(sqliteStorage(path), failRank))
  try {
    await client.remember(original)
    expect(await client.recall({ ...request, query: "absent" })).toEqual([])
    expect((await client.recall(request))[0]?.record).toEqual(original)
    using second = new DatabaseSync(path)
    second.exec("DROP TABLE terms")
    await expect(client.recall(request)).rejects.toMatchObject(storageError)
    await expect(client.contextCapsule(request, 25)).rejects.toMatchObject(storageError)
    await expect(client.remember({ ...original, id: "b" })).rejects.toMatchObject(storageError)
    expect(second.prepare("SELECT count(*) AS n FROM records").get()?.n).toBe(1)
  } finally {
    await client.close()
  }
})

test("one connection per scope, disabled capability absent, storage failures are typed", async () => {
  using dir = directory()
  const layer = sqliteStorage(":memory:", { pushdown: false })
  const store = await Effect.runPromise(
    Effect.gen(function* () {
      const storage = yield* Storage
      expect("search" in storage).toBe(false)
      yield* remember(original)
      expect((yield* recall(request))[0]?.record).toEqual(original)
      return storage
    }).pipe(Effect.provide(Layer.merge(layer, Bm25Algorithm))),
  )
  await expect(Effect.runPromise(store.save(original))).rejects.toMatchObject(storageError)
  await expect(Effect.runPromise(store.save({ ...original, id: "new" }))).rejects.toMatchObject(
    storageError,
  )
  await using invalid = open(join(dir.path, "missing", "db.sqlite"))
  await expect(invalid.remember(original)).rejects.toMatchObject(storageError)
  await expect(invalid.recall(request)).rejects.toMatchObject(storageError)
})

test("words with a shared 32 KiB prefix remain distinct beyond the FTS5 token limit", async () => {
  await using memory = open(":memory:")
  const prefix = "x".repeat(32768)
  await memory.remember({ ...original, content: prefix + "a" })
  expect(await memory.recall({ ...request, query: prefix + "b" })).toEqual([])
  expect(await memory.recall({ ...request, query: prefix + "a" })).toHaveLength(1)
})

test("opening an unrelated or newer database never adopts its tables or changes its version", async () => {
  using dir = directory()
  for (const version of [0, 1, 2]) {
    const path = join(dir.path, "foreign-" + version + ".db")
    using db = new DatabaseSync(path)
    db.exec(`PRAGMA user_version = ${version};
      CREATE TABLE records (namespace, id, content, validFrom, validUntil, rowid_key);
      INSERT INTO records VALUES ('lab', 'a', 'x', NULL, NULL, 1)`)
    if (version === 2) db.exec("PRAGMA application_id = 0x41555241")
    await using client = open(path, false)
    await expect(client.recall(request)).rejects.toMatchObject(storageError)
    expect(db.prepare("PRAGMA user_version").get()?.user_version).toBe(version)
    expect(db.prepare("SELECT name FROM sqlite_schema").all()).toEqual([{ name: "records" }])
  }
  const existing = join(dir.path, "unversioned.db")
  using db = new DatabaseSync(existing)
  db.exec("CREATE TABLE unrelated (value)")
  await using client = open(existing)
  await expect(client.remember(original)).rejects.toMatchObject(storageError)
  expect(db.prepare("PRAGMA user_version").get()?.user_version).toBe(0)
  expect(db.prepare("SELECT name FROM sqlite_schema").all()).toEqual([{ name: "unrelated" }])
})

test("rejects ambiguous paths instead of silently creating an ephemeral or aliased database", async () => {
  using dir = directory()
  for (const path of ["", "file:", "file:probe?mode=memory", join(dir.path, "x\ud800")]) {
    await using client = open(path)
    await expect(client.remember(original), path).rejects.toMatchObject(storageError)
  }
})

test("only adopts UTF-8 databases so BINARY always compares UTF-8 ids", async () => {
  using dir = directory()
  for (const encoding of ["UTF-16le", "UTF-16be"]) {
    const path = join(dir.path, encoding + ".db")
    using db = new DatabaseSync(path)
    db.exec("PRAGMA encoding='" + encoding + "'; CREATE TABLE d(a); DROP TABLE d")
    await using client = open(path)
    await expect(client.remember(original)).rejects.toMatchObject(storageError)
    expect(db.prepare("SELECT name FROM sqlite_schema").all()).toEqual([])
  }
  await using client = open(join(dir.path, "utf8.db"))
  for (const id of ["𐀀", "ｚ", "Ā", "a"]) await client.remember({ ...original, id })
  expect((await client.recall({ ...request, limit: 4 })).map((hit) => hit.record.id)).toEqual([
    "a",
    "Ā",
    "ｚ",
    "𐀀",
  ])
})

test("invalid stored records surface through StorageError on both read paths", async () => {
  using dir = directory()
  const path = join(dir.path, "bad.db")
  await using direct = open(path)
  await direct.remember(original)
  using db = new DatabaseSync(path)
  db.exec("UPDATE records SET content = ' '")
  await expect(direct.recall(request)).rejects.toMatchObject(storageError)
  await using fallback = open(path, false)
  await expect(fallback.recall(request)).rejects.toMatchObject(storageError)
})

test("Node Unicode 17 omits U+0558, while the TS path uses the Rust Unicode 18 table", async () => {
  using dir = directory()
  const path = join(dir.path, "unicode.db")
  await using direct = open(path)
  await direct.remember({ ...original, content: "\u0558" })
  const query = { ...request, query: "\u0558" }
  expect(await direct.recall(query)).toEqual([])
  await using fallback = open(path, false)
  expect(await fallback.recall(query)).toHaveLength(1)
})

test("capsules follow the pushed order, preserve the visible page and honor the budget", async () => {
  await using memory = open(":memory:")
  const text = "x " + "星".repeat(40)
  await memory.remember({ ...original, id: "b", content: text })
  await memory.remember({ ...original, content: text })
  await memory.remember({ ...original, id: "0", validUntil: request.at })
  const none = await memory.contextCapsule(request, 24)
  expect(none.entries).toEqual([])
  expect(none.omittedCount).toBe(2)
  const small = await memory.contextCapsule(request, 25)
  expect(small.entries.map((entry) => entry.id)).toEqual(["a"])
  expect(small.entries[0]?.truncated).toBe(true)
  expect(small.estimatedTokens).toBe(25)
  expect(small.omittedCount).toBe(1)
  expect((await memory.recall(request))[0]?.record.content).toBe(text)
})
