import { hash } from "node:crypto"
import { DatabaseSync, type SQLOutputValue } from "node:sqlite"
import { Effect, Layer, Result } from "effect"
import {
  Storage,
  StorageError,
  decodeRecord,
  type MemoryRecord,
  type RecallQuery,
} from "@aura-memory/service-memory"

function transaction<A>(db: DatabaseSync, run: () => A): A {
  db.exec("BEGIN")
  try {
    const result = run()
    db.exec("COMMIT")
    return result
  } catch (error) {
    if (db.isTransaction) db.exec("ROLLBACK")
    throw error
  }
}

const fts = `fts5(body, tokenize="ascii tokenchars '_'")`

const applicationId = 0x41555241 // AURA

function open(path: string) {
  // SQLite interprets file: URIs (including mode=memory). Only :memory: opts into volatile storage.
  if (!path || path.startsWith("file:") || /[\0\ud800-\udfff]/u.test(path)) {
    throw new Error("Invalid SQLite path")
  }
  const db = new DatabaseSync(path)
  try {
    transaction(db, () => {
      if (db.prepare("PRAGMA encoding").get()?.encoding !== "UTF-8") {
        throw new Error("Expected UTF-8 database")
      }
      const version = db.prepare("PRAGMA user_version").get()?.user_version
      const owner = db.prepare("PRAGMA application_id").get()?.application_id
      if (
        owner === 0 &&
        version === 0 &&
        !db.prepare("SELECT 1 FROM sqlite_schema LIMIT 1").get()
      ) {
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
          CREATE VIRTUAL TABLE terms USING ${fts};
          PRAGMA application_id = ${applicationId};
          PRAGMA user_version = 1;
        `)
      } else if (owner !== applicationId || version !== 1) {
        throw new Error("Unknown database or unsupported schema version")
      }
    })
    return db
  } catch (error) {
    db.close()
    throw error
  }
}

// @aura-source src/lexical.rs:L239-L244
function words(text: string) {
  return Array.from(text.match(/[\p{Alphabetic}\p{Number}_]+/gu) ?? [], (token) => {
    const word = token.toLowerCase()
    // One UTF-16 unit takes at most three UTF-8 bytes. FTS5 truncates terms at 32768 bytes.
    return word.length <= 10922 ? "w" + word : "h" + hash("sha256", word)
  })
}

// @aura-source src/record.rs:L214-L252
// @aura-source src/lexical.rs:L31-L75
function insert(db: DatabaseSync, record: MemoryRecord) {
  return transaction(db, () => {
    const { namespace, id, content, validFrom, validUntil } = record
    const row = db
      .prepare(`
      INSERT INTO records (namespace, id, content, validFrom, validUntil)
      VALUES (?, ?, ?, ?, ?) ON CONFLICT(namespace, id) DO NOTHING
    `)
      .run(namespace, id, content, validFrom ?? null, validUntil ?? null)
    if (!row.changes) throw new StorageError({ reason: "duplicate id" })
    const terms = words(content)
    if (terms.length) {
      db.prepare("INSERT INTO terms (rowid, body) VALUES (?, ?)").run(
        row.lastInsertRowid,
        terms.join(" "),
      )
    }
    return Object.freeze({ ...record })
  })
}

const fields = "namespace, id, content, validFrom, validUntil"
const visible = `namespace = :namespace AND (validFrom IS NULL OR validFrom <= :at)
                 AND (validUntil IS NULL OR :at < validUntil)`

// @aura-source src/record.rs:L286-L303
// @aura-source src/lexical.rs:L109-L232
// FTS5 computes df, N and average length across its entire table, before SQL filters.
// The common single-corpus case queries the durable postings directly. For mixed corpora
// synchronize a connection-local subset by rowid. Only immutable records can be appended.
function corpus(db: DatabaseSync, scope: { namespace: string; at: number }) {
  if (!db.prepare(`SELECT 1 FROM records WHERE NOT (${visible}) LIMIT 1`).get(scope)) {
    return "terms"
  }
  db.exec(`CREATE VIRTUAL TABLE IF NOT EXISTS temp.scoped USING ${fts}`)
  const ids = `SELECT rowid_key FROM records WHERE ${visible}`
  db.prepare(`DELETE FROM scoped WHERE rowid NOT IN (${ids})`).run(scope)
  db.prepare(`
    INSERT INTO scoped(rowid, body)
    SELECT rowid, body FROM terms WHERE rowid IN (${ids} EXCEPT SELECT rowid FROM scoped)
  `).run(scope)
  return "scoped"
}

function search(db: DatabaseSync, { namespace, query, at, limit }: RecallQuery) {
  const terms = [...new Set(words(query))].sort()
  if (!terms.length) return []
  const match = terms.map((term) => '"' + term + '"').join(" OR ")
  return transaction(db, () => {
    const index = corpus(db, { namespace, at })
    return db
      .prepare(`
      SELECT ${fields}, -bm25(${index}) AS score
      FROM ${index} JOIN records ON records.rowid_key = ${index}.rowid
      WHERE ${index} MATCH :match AND ${visible}
      ORDER BY score DESC, id COLLATE BINARY ASC LIMIT :limit
    `)
      .all({ namespace, at, match, limit })
  })
}

type Row = Record<string, SQLOutputValue>
function decode({ namespace, id, content, validFrom, validUntil }: Row) {
  return decodeRecord({
    namespace,
    id,
    content,
    ...(validFrom === null ? {} : { validFrom }),
    ...(validUntil === null ? {} : { validUntil }),
  }).pipe(Effect.mapError(() => new StorageError({ reason: "invalid stored record" })))
}

function decodeHit(row: Row) {
  const score = row.score
  if (typeof score !== "number" || !Number.isFinite(score)) {
    return Effect.fail(new StorageError({ reason: "invalid stored score" }))
  }
  return Effect.map(decode(row), (record) => ({ record, score }))
}

function attempt<A>(reason: string, run: () => A) {
  return Effect.try({
    try: run,
    catch: (error) => (error instanceof StorageError ? error : new StorageError({ reason })),
  })
}

export function sqliteStorage(
  path: string,
  { pushdown = true }: { readonly pushdown?: boolean } = {},
): Layer.Layer<Storage> {
  return Layer.effect(
    Storage,
    Effect.gen(function* () {
      // createMemory accepts infallible layers. Surface acquisition failure through Storage methods.
      const connection = yield* Effect.acquireRelease(
        Effect.result(attempt("sqlite open failed", () => open(path))),
        (result) =>
          Effect.sync(() => {
            if (Result.isSuccess(result)) result.success.close()
          }),
      )
      function use<A>(reason: string, run: (db: DatabaseSync) => A) {
        return Effect.flatMap(Effect.fromResult(connection), (db) => attempt(reason, () => run(db)))
      }
      const save = (record: MemoryRecord) => use("sqlite save failed", (db) => insert(db, record))
      const read = (namespace: string) =>
        use("sqlite read failed", (db) =>
          db
            .prepare(`SELECT ${fields} FROM records WHERE namespace = ? ORDER BY rowid_key`)
            .all(namespace),
        ).pipe(Effect.flatMap((rows) => Effect.forEach(rows, decode)))
      if (!pushdown) return Storage.of({ save, read })
      return Storage.of({
        save,
        read,
        search: (query) =>
          use("sqlite search failed", (db) => search(db, query)).pipe(
            Effect.flatMap((rows) => Effect.forEach(rows, decodeHit)),
          ),
      })
    }),
  )
}
