import { mkdtempDisposableSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test"
import { Layer } from "effect"
import { Bm25Algorithm, createMemory, MultiSignalAlgorithm } from "@aura-memory/service-memory"
import { sqliteStorage } from "@aura-memory/infra-storage-node"
import corpus from "../../../fixtures/evaluation/lexical-quality.json" with { type: "json" }
import tagged from "../../../fixtures/golden/phase-2/tags.json" with { type: "json" }
import golden from "../../../fixtures/golden/phase-2/lexical-quality.json" with { type: "json" }

type Memory = ReturnType<typeof createMemory>
type Open = (path: string) => Memory

// Each corpus has its own directory and 19–43 individually committed records.
// Budget slow storage only for setup. All live and restart assertions share
// the original five-second test timeout.
function fileCorpus(open: Open, seed: (writer: Memory) => Promise<void>) {
  let dir: ReturnType<typeof mkdtempDisposableSync>
  let path: string
  let client: Memory
  beforeAll(async () => {
    dir = mkdtempDisposableSync(join(tmpdir(), "aura corpus "))
    path = join(dir.path, "records.sqlite")
    client = open(path)
    await seed(client)
  }, 60_000)
  afterAll(async () => {
    try {
      await client?.close()
    } finally {
      dir?.remove()
    }
  })
  return {
    live: () => client,
    async reopen(openAgain = open) {
      await client.close()
      client = openAgain(path)
      return client
    },
  }
}

const namespace = "lab"
const at = 100
const sqlite =
  (pushdown: boolean): Open =>
  (path) =>
    createMemory(Layer.merge(sqliteStorage(path, { pushdown }), Bm25Algorithm))

async function seed(memory: Memory, noise: boolean) {
  const documents = noise ? corpus.documents.toReversed() : corpus.documents
  for (const { id, content } of documents) {
    await memory.remember({ namespace, id, content, validFrom: at, validUntil: 200 })
  }
  if (noise) {
    const content = corpus.queries.map((q) => q.query).join(" ")
    await memory.remember({ namespace: "other", id: "m01", content })
    await memory.remember({ namespace, id: "expired", content, validUntil: at })
    await memory.remember({ namespace, id: "future", content, validFrom: at + 1 })
  }
}

async function read(memory: Memory, fts: boolean) {
  const rows = []
  for (const { id, query } of corpus.queries) {
    const request = { namespace, at, limit: 3, query }
    const hits = await memory.recall(request)
    const capsule = await memory.contextCapsule(request, 64)
    if (id === "q08") {
      const topTwo = await memory.recall({ ...request, limit: 2 })
      expect(topTwo).toEqual(hits.slice(0, 2))
      expect(topTwo.map((hit) => hit.record.id)).toEqual(fts ? ["m04", "m25"] : ["m04", "m33"])
    }
    rows.push({ id, hits, capsule })
  }
  return rows
}

async function inMemory(mode: "bm25" | "fts-with-noise") {
  const fts = mode === "fts-with-noise"
  const memory = fts ? sqlite(true)(":memory:") : createMemory()
  try {
    await seed(memory, fts)
    return await read(memory, fts)
  } finally {
    await memory.close()
  }
}

describe("SQLite fallback", () => {
  const file = fileCorpus(sqlite(false), (writer) => seed(writer, true))
  test("replays Rust exactly with scoped noise and reversed writes", async () => {
    const memory = await inMemory("bm25")
    const fallback = await read(file.live(), false)
    expect(await read(await file.reopen(), false)).toStrictEqual(fallback)
    expect(fallback).toEqual(memory)
    expect(
      fallback.map((row) => row.hits.map(({ record, score }) => ({ id: record.id, score }))),
    ).toEqual(golden.cases.map((c) => c.expected))
  })
})

describe("FTS5", () => {
  const file = fileCorpus(sqlite(true), (writer) => seed(writer, false))
  test("preserves capsules and changes scores and one tie", async () => {
    const memory = await inMemory("bm25")
    const direct = await read(file.live(), true)
    expect(await read(await file.reopen(), true)).toStrictEqual(direct)
    expect(await inMemory("fts-with-noise")).toEqual(direct)
    expect(direct.map((row) => row.capsule)).toEqual(memory.map((row) => row.capsule))
    for (const [i, row] of direct.entries()) {
      const expected = memory[i]
      expect(row.id).toBe(expected?.id)
      expect(
        row.hits.map((hit) => hit.record.id),
        row.id,
      ).toEqual(
        row.id === "q08" ? ["m04", "m25", "m33"] : expected?.hits.map((hit) => hit.record.id),
      )
      for (const hit of row.hits) {
        const other = expected?.hits.find((item) => item.record.id === hit.record.id)
        expect(hit.record).toEqual(other?.record)
        expect(hit.score).toBeGreaterThan(0)
        expect(hit.score).not.toEqual(other?.score)
      }
    }
    const tolerance = 1e-12
    const top = direct.find((row) => row.id === "q01")?.hits[0]
    expect(Math.abs((top?.score ?? 0) - 6.3190845823304524)).toBeLessThan(tolerance)
    const tie = direct.find((row) => row.id === "q08")?.hits
    expect(tie?.[1]?.score).toEqual(tie?.[2]?.score)
  })
})

describe("tagged SQLite records", () => {
  const { namespace, limit } = tagged
  const file = fileCorpus(
    (path) => createMemory(Layer.merge(sqliteStorage(path), MultiSignalAlgorithm)),
    async (writer) => {
      for (const item of tagged.documents) await writer.remember({ ...item, namespace })
      for (const scope of [
        { namespace: "other" },
        { namespace, validUntil: 100 },
        { namespace, validFrom: 101 },
      ]) {
        const id = "noise-" + JSON.stringify(scope)
        await writer.remember({ ...scope, id, content: "route", tags: ["route"] })
      }
    },
  )
  test("replay all four signals after a restart with pushdown off", async () => {
    // Explicit direct search has precedence and never indexes tags as body terms.
    expect(await file.live().recall({ namespace, limit, at: 100, query: "route" })).toEqual([])
    const memory = await file.reopen((path) =>
      createMemory(Layer.merge(sqliteStorage(path, { pushdown: false }), MultiSignalAlgorithm)),
    )
    for (const { input, expected } of tagged.cases) {
      const q = { namespace, limit, query: input.query, at: 100 }
      const hits = await memory.recall(q)
      expect(
        hits.map(({ record, score }) => ({ id: record.id, score })),
        input.id,
      ).toStrictEqual(expected.fused)
      expect((await memory.contextCapsule(q, 512)).entries.map((e) => e.id)).toEqual(
        expected.fused.map((h) => h.id),
      )
    }
  })
})
