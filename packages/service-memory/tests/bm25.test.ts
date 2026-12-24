import { expect, test } from "vite-plus/test"
import fixture from "../../../fixtures/golden/phase-1/lexical.json" with { type: "json" }
import memory from "../../../fixtures/golden/phase-1/memory.json" with { type: "json" }
import { rankBm25 } from "../src/bm25.ts"

test("the original Rust top two match exactly without tolerance", () => {
  const { input, expected } = memory.ranking
  const { namespace, query } = input
  const hits = rankBm25(
    input.records.map((r) => ({ ...r, namespace })),
    { namespace, query, at: 0, limit: 2 },
  )
  expect(hits.map((h) => h.record.id)).toEqual(expected.ids)
  expect(hits.map((h) => h.score)).toEqual(expected.scores)
})

for (const { name, input, expected } of fixture.cases) {
  test("Rust lexical search matches exactly for " + name, () => {
    for (const rows of [input.records, input.records.toReversed()]) {
      const hits = rankBm25(rows, input.request)
      expect(hits.map(({ record, score }) => ({ id: record.id, score }))).toEqual(expected)
      expect(rankBm25(rows, { ...input.request, limit: 0 })).toEqual([])
    }
  })
}
