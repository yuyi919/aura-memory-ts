import { mkdtempDisposableSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, test } from "vite-plus/test"
import { Layer } from "effect"
import { Bm25Algorithm, createMemory } from "@aura-memory/service-memory"
import { sqliteStorage } from "@aura-memory/infra-storage-node"
import corpus from "../../../fixtures/evaluation/lexical-quality.json" with { type: "json" }
import golden from "../../../fixtures/golden/phase-2/lexical-quality.json" with { type: "json" }

async function replay(mode: "memory" | "fallback" | "fts", noise = false, path = ":memory:") {
  const memory =
    mode === "memory"
      ? createMemory()
      : createMemory(Layer.merge(sqliteStorage(path, { pushdown: mode === "fts" }), Bm25Algorithm))
  const namespace = "lab"
  const at = 100
  try {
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
    const rows = []
    for (const { id, query } of corpus.queries) {
      const request = { namespace, at, limit: 3, query }
      const hits = await memory.recall(request)
      const capsule = await memory.contextCapsule(request, 64)
      if (id === "q08") {
        const topTwo = await memory.recall({ ...request, limit: 2 })
        expect(topTwo).toEqual(hits.slice(0, 2))
        expect(topTwo.map((hit) => hit.record.id)).toEqual(
          mode === "fts" ? ["m04", "m25"] : ["m04", "m33"],
        )
      }
      rows.push({ id, hits, capsule })
    }
    return rows
  } finally {
    await memory.close()
  }
}

test("read-only retrieval replays Rust exactly, FTS5 changes scores and one tie", async () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), "aura corpus "))
  const memory = await replay("memory")
  const fallback = await replay("fallback", true, join(dir.path, "fallback.sqlite"))
  expect(fallback).toEqual(memory)
  expect(
    fallback.map((row) => row.hits.map(({ record, score }) => ({ id: record.id, score }))),
  ).toEqual(golden.cases.map((c) => c.expected))
  const direct = await replay("fts", false, join(dir.path, "fts.sqlite"))
  expect(await replay("fts", true)).toEqual(direct)
  expect(direct.map((row) => row.capsule)).toEqual(memory.map((row) => row.capsule))
  for (const [i, row] of direct.entries()) {
    const expected = memory[i]
    expect(row.id).toBe(expected?.id)
    expect(
      row.hits.map((hit) => hit.record.id),
      row.id,
    ).toEqual(row.id === "q08" ? ["m04", "m25", "m33"] : expected?.hits.map((hit) => hit.record.id))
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
