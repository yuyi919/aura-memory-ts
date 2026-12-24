import { mkdtempDisposableSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { Layer } from "effect"
import { expect, test } from "vite-plus/test"
import { Bm25Algorithm, createMemory } from "@aura-memory/service-memory"
import { sqliteStorage } from "@aura-memory/infra-storage-node"

const plain = { namespace: "lab", id: "a", content: "body" }
const tagged = {
  ...plain,
  id: "b",
  tags: ["Label", "label", "Label", "", " \t", "a\0b", "星🌌"],
}
const query = { namespace: "lab", query: "body", at: 5, limit: 10 }
const directory = () => mkdtempDisposableSync(join(tmpdir(), "aura-tags-"))
function open(path: string, pushdown = true) {
  const memory = createMemory(Layer.merge(sqliteStorage(path, { pushdown }), Bm25Algorithm))
  return { ...memory, [Symbol.asyncDispose]: memory.close }
}

test("reopening preserves exact tags on both read paths without indexing them", async () => {
  using dir = directory()
  const path = join(dir.path, "tags.db")
  {
    await using writer = open(path, false)
    expect(await writer.remember(tagged)).toStrictEqual(tagged)
  }
  for (const pushdown of [true, false]) {
    await using reader = open(path, pushdown)
    expect((await reader.recall(query)).map((hit) => hit.record)).toStrictEqual([tagged])
    expect(await reader.recall({ ...query, query: "label" })).toEqual([])
  }
})

const storageError = { _tag: "StorageError" }
function format(db: DatabaseSync) {
  return {
    version: db.prepare("PRAGMA user_version").get()?.user_version,
    tags: db.prepare("SELECT type FROM pragma_table_info('records') WHERE name = 'tags_json'").get()
      ?.type,
  }
}

test("an existing v1 file upgrades on [] and both live readers see v2 in the next transaction", async () => {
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
      validUntil REAL,
      UNIQUE(namespace, id)
    ) STRICT;
    CREATE VIRTUAL TABLE terms USING fts5(body, tokenize="ascii tokenchars '_'");
    PRAGMA application_id = 0x41555241;
    PRAGMA user_version = 1;
    INSERT INTO records VALUES (42, 'lab', 'a', 'body', NULL, NULL);
    INSERT INTO terms (rowid, body) VALUES (42, 'wbody');
  `)
  await using direct = open(path)
  await using fallback = open(path, false)
  await direct.remember({ ...plain, namespace: "other" })
  const before = await direct.recall(query)
  expect(before).toEqual([{ record: plain, score: 1e-6 }])
  expect((await fallback.recall(query)).map((hit) => hit.record)).toStrictEqual([plain])
  expect(format(db)).toEqual({ version: 1, tags: undefined })

  const empty = { ...plain, id: "c", tags: [] }
  {
    await using writer = open(path)
    await writer.remember(empty)
  }
  expect(format(db)).toEqual({ version: 2, tags: "TEXT" })
  expect(await direct.recall(query)).toEqual([...before, { record: empty, score: 1e-6 }])
  expect((await fallback.recall(query)).map((hit) => hit.record)).toStrictEqual([plain, empty])
  await fallback.remember(tagged)
  const after = { ...plain, id: "d" }
  await direct.remember(after)
  expect((await direct.recall(query)).map((hit) => hit.record)).toStrictEqual([
    plain,
    tagged,
    empty,
    after,
  ])
  expect(db.prepare("SELECT rowid_key, tags_json FROM records ORDER BY rowid_key").all()).toEqual([
    { rowid_key: 42, tags_json: null },
    { rowid_key: 43, tags_json: null },
    { rowid_key: 44, tags_json: "[]" },
    { rowid_key: 45, tags_json: JSON.stringify(tagged.tags) },
    { rowid_key: 46, tags_json: null },
  ])
})

test("duplicate and deferred commit failures roll back v2, rows and FTS before retry", async () => {
  using dir = directory()
  const path = join(dir.path, "rollback.db")
  await using writer = open(path)
  await writer.remember(plain)
  using db = new DatabaseSync(path)
  const v1 = { version: 1, tags: undefined }
  await expect(writer.remember({ ...tagged, id: plain.id })).rejects.toMatchObject(storageError)
  expect(format(db)).toEqual(v1)
  db.exec(`
    CREATE TABLE faults (parent INTEGER REFERENCES records(rowid_key) DEFERRABLE INITIALLY DEFERRED);
    CREATE TRIGGER fail_commit AFTER INSERT ON records BEGIN
      INSERT INTO faults VALUES (-1);
    END;
  `)
  await expect(writer.remember(tagged)).rejects.toMatchObject(storageError)
  expect(format(db)).toEqual(v1)
  expect(db.prepare("SELECT id FROM records").all()).toEqual([{ id: plain.id }])
  expect(db.prepare("SELECT rowid, body FROM terms").all()).toEqual([{ rowid: 1, body: "wbody" }])
  db.exec("DROP TRIGGER fail_commit")
  const input = { ...tagged, tags: [...tagged.tags] }
  const saved = await writer.remember(input)
  input.tags.length = 0
  expect(saved).toStrictEqual(tagged)
  expect(Object.isFrozen(saved.tags)).toBe(true)
  expect(format(db)).toEqual({ version: 2, tags: "TEXT" })
  expect((await writer.recall(query)).map((hit) => hit.record)).toStrictEqual([plain, tagged])
})

test("both readers surface malformed JSON, tags and Unicode as StorageError", async () => {
  using dir = directory()
  const path = join(dir.path, "corrupt.db")
  await using direct = open(path)
  await direct.remember(tagged)
  await using fallback = open(path, false)
  using db = new DatabaseSync(path)
  for (const bad of ["", "{", "null", "{}", '"label"', '["ok",1]', '["\\ud800"]', '["ok"]\0']) {
    db.prepare("UPDATE records SET tags_json = ?").run(bad)
    await expect(direct.recall(query)).rejects.toMatchObject(storageError)
    await expect(fallback.recall(query)).rejects.toMatchObject(storageError)
  }
  db.exec("UPDATE records SET tags_json = CAST(x'5B22FF225D' AS TEXT)")
  await expect(direct.recall(query)).rejects.toMatchObject(storageError)
  await expect(fallback.recall(query)).rejects.toMatchObject(storageError)
})

test("changed headers and incompatible records or terms never get adopted or migrated", async () => {
  using dir = directory()
  for (const [index, change] of [
    "PRAGMA application_id = 1",
    "PRAGMA user_version = 2",
    "PRAGMA user_version = 3",
    "ALTER TABLE records ADD COLUMN tags_json TEXT",
    "ALTER TABLE records ADD COLUMN tags_json INTEGER; PRAGMA user_version = 2",
    "DROP TABLE terms; CREATE TABLE terms (body TEXT)",
    "DROP TABLE terms; CREATE VIRTUAL TABLE terms USING fts5(body)",
  ].entries()) {
    const path = join(dir.path, index + ".db")
    await using direct = open(path)
    await direct.remember(plain)
    using db = new DatabaseSync(path)
    db.exec(change)
    const original = format(db)
    await using fallback = open(path, false)
    for (const client of [direct, fallback]) {
      await expect(client.recall(query), change).rejects.toMatchObject(storageError)
      await expect(client.remember(tagged), change).rejects.toMatchObject(storageError)
    }
    expect(format(db)).toEqual(original)
    expect(db.prepare("SELECT id FROM records").all()).toEqual([{ id: plain.id }])
  }
})
