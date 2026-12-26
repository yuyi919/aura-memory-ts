import { mkdtempDisposableSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { Effect, Layer } from "effect"
import { expect, test } from "vite-plus/test"
import { Bm25Algorithm, createMemory, InMemoryStorage, Storage } from "@aura-memory/service-memory"
import { sqliteStorage } from "@aura-memory/infra-storage-node"

const directory = () => mkdtempDisposableSync(join(tmpdir(), "aura-facts-"))
const original = { namespace: "lab", id: "a", content: "orchard" }
const query = { namespace: "lab", query: "orchard", at: 1, limit: 10 }
const storageError = { _tag: "StorageError" }

function open(path: string, pushdown = true) {
  const memory = createMemory(Layer.merge(sqliteStorage(path, { pushdown }), Bm25Algorithm))
  return { ...memory, [Symbol.asyncDispose]: memory.close }
}

function format(db: DatabaseSync) {
  return {
    version: db.prepare("PRAGMA user_version").get()?.user_version,
    columns: db.prepare("SELECT name, type FROM pragma_table_info('records') WHERE cid >= 6").all(),
  }
}

test.each([1, 2])(
  "upgrading v%i preserves old rows and live readers across failures",
  async (version) => {
    using dir = directory()
    const path = join(dir.path, "legacy.db")
    using db = new DatabaseSync(path)
    db.exec(`
      CREATE TABLE records (
        rowid_key INTEGER PRIMARY KEY,
        namespace TEXT NOT NULL,
        id TEXT NOT NULL,
        content TEXT NOT NULL,
        validFrom REAL,
        validUntil REAL,${version === 2 ? " tags_json TEXT," : ""}
        UNIQUE(namespace, id)
      ) STRICT;
      CREATE VIRTUAL TABLE terms USING fts5(body, tokenize="ascii tokenchars '_'");
      PRAGMA application_id = 0x41555241;
      PRAGMA user_version = ${version};
      INSERT INTO records (rowid_key, namespace, id, content) VALUES (42, 'lab', 'a', 'orchard');
      INSERT INTO terms (rowid, body) VALUES (42, 'worchard');
    `)
    if (version === 2) db.exec(`UPDATE records SET tags_json = '["old"]'`)
    const old = version === 2 ? { ...original, tags: ["old"] } : original
    const tagged = { ...original, id: "b", pinned: false, tags: ["new"] }
    await using direct = open(path)
    await using fallback = open(path, false)
    for (const reader of [direct, fallback]) {
      expect((await reader.recall(query)).map((hit) => hit.record)).toStrictEqual([old])
    }

    const before = format(db)
    expect(before.version).toBe(version)
    await using writer = open(path)
    await expect(writer.remember({ ...tagged, id: old.id })).rejects.toMatchObject(storageError)
    expect(format(db)).toEqual(before)
    db.exec(`
      CREATE TABLE faults (parent INTEGER REFERENCES records(rowid_key) DEFERRABLE INITIALLY DEFERRED);
      CREATE TRIGGER fail_commit AFTER INSERT ON records BEGIN
        INSERT INTO faults VALUES (-1);
      END;
    `)
    await expect(writer.remember(tagged)).rejects.toMatchObject(storageError)
    expect(format(db)).toEqual(before)
    expect(db.prepare("SELECT rowid_key FROM records").all()).toEqual([{ rowid_key: 42 }])
    expect(db.prepare("SELECT rowid FROM terms").all()).toEqual([{ rowid: 42 }])
    db.exec("DROP TRIGGER fail_commit")

    expect(await writer.remember(tagged)).toStrictEqual(tagged)
    expect(format(db)).toEqual({
      version: 3,
      columns: [
        { name: "tags_json", type: "TEXT" },
        { name: "pinned", type: "INTEGER" },
      ],
    })
    for (const reader of [direct, fallback]) {
      expect((await reader.recall(query)).map((hit) => hit.record)).toStrictEqual([old, tagged])
    }
    await direct.remember({ ...original, id: "c" })
    await fallback.remember({ ...original, id: "d", pinned: true })
    expect(db.prepare("SELECT rowid_key, pinned FROM records ORDER BY rowid_key").all()).toEqual([
      { rowid_key: 42, pinned: null },
      { rowid_key: 43, pinned: 0 },
      { rowid_key: 44, pinned: null },
      { rowid_key: 45, pinned: 1 },
    ])
  },
)

test("two reopens preserve false, true and omitted pins with tags and reject duplicate changes", async () => {
  using dir = directory()
  const path = join(dir.path, "pins.db")
  const records = [
    { ...original, pinned: false },
    { ...original, id: "b", tags: ["X", "X"], pinned: false },
    { ...original, id: "c", tags: [], pinned: true },
    { ...original, id: "d", tags: ["X"] },
  ]
  {
    await using writer = open(path, false)
    for (const record of records) expect(await writer.remember(record)).toStrictEqual(record)
  }
  for (const pushdown of [true, false]) {
    await using reader = open(path, pushdown)
    await expect(reader.remember({ ...original, pinned: true })).rejects.toMatchObject(storageError)
    expect((await reader.recall(query)).map((hit) => hit.record)).toStrictEqual(records)
  }
})

test("both readers reject out-of-range pins even if a writer bypasses CHECK", async () => {
  using dir = directory()
  const path = join(dir.path, "bad.db")
  await using direct = open(path)
  await direct.remember({ ...original, pinned: true })
  using db = new DatabaseSync(path)
  expect(() => db.exec("UPDATE records SET pinned = 2")).toThrow(/CHECK constraint failed/)
  db.exec("PRAGMA ignore_check_constraints = ON; UPDATE records SET pinned = 2")
  await using fallback = open(path, false)
  for (const reader of [direct, fallback]) {
    await expect(reader.recall(query)).rejects.toMatchObject(storageError)
  }
})

test("an unchecked INTEGER column cannot stand in for the v3 schema", async () => {
  using dir = directory()
  const path = join(dir.path, "forged.db")
  await using direct = open(path)
  await direct.remember({ ...original, tags: [] })
  using db = new DatabaseSync(path)
  db.exec("ALTER TABLE records ADD COLUMN pinned INTEGER; PRAGMA user_version = 3")
  await using fallback = open(path, false)
  for (const client of [direct, fallback]) {
    await expect(client.recall(query)).rejects.toMatchObject(storageError)
    await expect(client.remember({ ...original, id: "b", pinned: true })).rejects.toMatchObject(
      storageError,
    )
  }
  expect(db.prepare("SELECT id FROM records").all()).toEqual([{ id: "a" }])
})

test.each([true, false])(
  "reopening preserves both adjacent validFrom boundaries with pushdown=%s",
  async (pushdown) => {
    using dir = directory()
    for (const { validFrom, at, count } of [
      { validFrom: 1.1179999999999999, at: 1.1179999999999999, count: 1 },
      { validFrom: 1.1280000000000001, at: 1.128, count: 0 },
    ]) {
      const path = join(dir.path, validFrom + ".db")
      const input = { ...original, validFrom }
      {
        await using writer = open(path, pushdown)
        await writer.remember(input)
        expect(await writer.recall({ ...query, at })).toHaveLength(count)
      }
      await using reader = open(path, pushdown)
      expect(await reader.recall({ ...query, at })).toHaveLength(count)
      const boundary = await reader.recall({ ...query, at: validFrom })
      expect(boundary.map((hit) => hit.record)).toStrictEqual([input])
    }
  },
)

for (const [name, layer] of [
  ["memory", InMemoryStorage],
  ["SQLite", sqliteStorage(":memory:")],
] as const)
  test(
    name +
      " direct Storage.save rejects inherited or invalid pins and stores exactly the returned snapshot",
    () =>
      Effect.runPromise(
        Effect.gen(function* () {
          const storage = yield* Storage
          if (!storage.read) throw new Error("expected scoped reads")
          const inherited = { ...original, __proto__: { pinned: false } }
          expect((yield* Effect.flip(storage.save(inherited)))._tag).toBe("StorageError")
          for (const pinned of [undefined, 0, 1, "false", null]) {
            // @ts-expect-error exercise untrusted JS inputs
            expect((yield* Effect.flip(storage.save({ ...original, pinned })))._tag).toBe(
              "StorageError",
            )
          }
          const throwing = {
            ...original,
            get pinned(): boolean {
              throw new Error("unavailable")
            },
          }
          expect((yield* Effect.flip(storage.save(throwing)))._tag).toBe("StorageError")
          expect(yield* storage.read("lab")).toStrictEqual([])
          let reads = 0
          const saved = yield* storage.save({
            ...original,
            get pinned() {
              return ++reads === 1
            },
          })
          expect(reads).toBe(1)
          expect(saved).toStrictEqual({ ...original, pinned: true })
          expect(yield* storage.read("lab")).toStrictEqual([saved])
          const mutable = { ...original, id: "deferred", pinned: true }
          const pending = storage.save(mutable)
          mutable.id = "different"
          mutable.pinned = false
          expect(yield* pending).toStrictEqual({ ...original, id: "deferred", pinned: true })
        }).pipe(Effect.provide(layer)),
      ),
  )
