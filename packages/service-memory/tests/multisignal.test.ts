import { expect, test } from "vite-plus/test"
import corpus from "../../../fixtures/evaluation/lexical-quality.json" with { type: "json" }
import golden from "../../../fixtures/golden/phase-2/multisignal.json" with { type: "json" }
import lexical from "../../../fixtures/golden/phase-2/lexical-quality.json" with { type: "json" }
import { createMultiSignalSearch } from "../src/multisignal.ts"
import type { Hit } from "../src/generated/memory.ts"

const { namespace, limit } = golden
const request = { namespace, at: 100, limit, query: "星空" }
const pairs = (hits: readonly Hit[]) => hits.map(({ record, score }) => ({ id: record.id, score }))

test("Rust per-signal and fused ranks match completely, including empty and singleton lists", () => {
  expect([namespace, limit]).toEqual(["lab", 3])
  expect(golden.cases.map((row) => row.input)).toEqual(
    corpus.queries.map(({ id, query }) => ({ id, query })),
  )
  expect(golden.cases.map((row) => row.expected.bm25)).toEqual(
    lexical.cases.map((row) => row.expected),
  )
  expect(golden.edgeCases).toHaveLength(4)
  const search = createMultiSignalSearch()
  for (const [documents, cases] of [
    [corpus.documents, golden.cases],
    [golden.edgeDocuments, golden.edgeCases],
  ] as const) {
    const records = documents.map((row) => ({ ...row, namespace }))
    for (const { input, expected } of cases) {
      const { sdr, bm25, ngram, fused } = search(records, { ...request, query: input.query })
      expect(
        { sdr: pairs(sdr), bm25: pairs(bm25), ngram: pairs(ngram), fused: pairs(fused) },
        input.id,
      ).toStrictEqual(expected)
    }
  }
})

test("a reused index tracks the current visible rows, mutable inputs and replacement metadata", () => {
  const search = createMultiSignalSearch()
  const mutable = { namespace, id: "x", content: "星空", validFrom: 100, validUntil: 110 }
  const rows = [
    mutable,
    { namespace: "other", id: "x", content: "星空" },
    { ...mutable, validFrom: 110, validUntil: 200, content: "sky" },
  ]
  // Three rank-one contributions normalize one float below 1 (Rust "identical text").
  expect(pairs(search(rows, request).fused)).toEqual([{ id: "x", score: 0.9999999403953552 }])
  expect(search(rows, { ...request, at: 99 }).fused).toEqual([])
  expect(search(rows, { ...request, at: 110 }).fused).toEqual([])
  expect(search(rows, request).fused[0]?.record).toEqual(mutable)
  mutable.validUntil = 105
  expect(search(rows, request).fused[0]?.record.validUntil).toEqual(105)
  mutable.content = "sky"
  expect(search(rows, request).fused).toEqual([])
  const foreign = search(rows, { ...request, namespace: "other" }).fused
  expect(foreign[0]?.record.namespace).toBe("other")
  expect(() => search([mutable, mutable], request)).toThrow(/duplicate/)
  expect(search(rows, { ...request, query: "sky" }).fused[0]?.record).toEqual(mutable)
})

test("Rust limits the SDR posting pool before reranking, including after insertion order changes", () => {
  const search = createMultiSignalSearch()
  const { documents, limit, forward, reverse } = golden.pool
  const rows = documents.map((row) => ({ ...row, namespace }))
  for (const [records, { input, expected }] of [
    [rows, forward],
    [rows.toReversed(), reverse],
    [rows, forward],
  ] as const) {
    const { sdr, bm25, ngram, fused } = search(records, { ...request, query: input.query, limit })
    expect({
      sdr: pairs(sdr),
      bm25: pairs(bm25),
      ngram: pairs(ngram),
      fused: pairs(fused),
    }).toStrictEqual(expected)
  }
})
