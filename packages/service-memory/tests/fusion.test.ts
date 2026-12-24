import { expect, test } from "vite-plus/test"
import golden from "../../../fixtures/golden/phase-2/fusion.json" with { type: "json" }
import { EmbeddingIndex } from "../src/embedding.ts"
import type { Hit } from "../src/generated/memory.ts"
import { createMultiSignalSearch } from "../src/multisignal.ts"
import { fuseSignals, type FusionMode } from "../src/fusion.ts"

const modes: readonly FusionMode[] = ["equal", "embedding_only", "family", "bm25_embedding"]
const { namespace, limit } = golden
const records = golden.documents.map(({ id, content, tags }) => ({
  id,
  content,
  namespace,
  ...(tags ? { tags } : {}),
}))
const byId = new Map(records.map((r) => [r.id, r]))
const pairs = (hits: readonly Hit[]) => hits.map(({ record, score }) => [record.id, score])
function hit(id: unknown, score: unknown): Hit {
  if (typeof id !== "string" || typeof score !== "number") throw new Error("malformed golden hit")
  const record = byId.get(id)
  if (!record) throw new Error("missing record")
  return { record, score }
}

test("the candidate lists and normalized RRF agree for each mode, including empty vector fallbacks", () => {
  const search = createMultiSignalSearch()
  const index = new EmbeddingIndex()
  for (const { id, content, vector } of golden.documents) {
    if (vector) expect(index.add({ namespace, id, content }, vector)).toBe(true)
  }
  expect(golden.cases).toHaveLength(10)
  for (const { input, expected } of golden.cases) {
    const embedding = input.vector ? index.search(records, input.vector, limit) : []
    expect(pairs(embedding), input.id).toStrictEqual(expected.embedding)
    expect(expected.modes.map((m) => m.mode)).toStrictEqual(modes)
    for (const [i, mode] of modes.entries()) {
      const { lists, fused } = search(
        records,
        { namespace, at: 100, limit, query: input.query },
        mode,
        () => embedding,
      )
      expect({ mode, lists: lists.map(pairs), fused: pairs(fused) }, input.id).toStrictEqual(
        expected.modes[i],
      )
    }
  }
})

test("BM25 is selected by identity and family fusion preserves its entire raw intermediate list", () => {
  expect(golden.synthetic).toHaveLength(4)
  const list = (ids: readonly string[] = []) => ids.map((id) => hit(id, 1))
  for (const { input, expected } of golden.synthetic) {
    const [sdr, bm25, ngram, tags] = input.lexical
    expect(input.lexical).toHaveLength(4)
    for (const [i, mode] of modes.entries()) {
      const signals = { sdr: list(sdr), bm25: list(bm25), ngram: list(ngram), tags: list(tags) }
      const { lists, fused } = fuseSignals(signals, list(input.embedding), mode, limit)
      expect({ mode, lists: lists.map(pairs), fused: pairs(fused) }).toStrictEqual(expected[i])
    }
  }
})
