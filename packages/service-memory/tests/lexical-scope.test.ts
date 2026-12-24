// @aura-aligned src/lexical.rs
import scope from "../../../fixtures/golden/phase-2/lexical-scope.json" with { type: "json" }
import { expect, test } from "vite-plus/test"
import { LexicalIndex, createBm25Ranker, rankBm25 } from "../src/bm25.ts"
import { idfLog } from "../src/idf-log.ts"
import type { Hit } from "../src/generated/memory.ts"

function row(n: number) {
  const doc = scope.documents[n]
  if (!doc) throw new Error("missing document")
  return doc
}

function view(ids: readonly number[]) {
  return new Map(ids.map((n) => [row(n).id, row(n)]))
}
const pairs = (hits: readonly Hit[]) => hits.map(({ record, score }) => ({ id: record.id, score }))

test("stale metadata can put the upstream IDF argument below one", () => {
  const negative = scope.cases.find((c) => c.name === "stale namespace metadata")?.expected.hits[0]
  expect(idfLog(Math.fround(0.8))).toBe(negative?.score)
  expect(() => idfLog(0)).toThrow(RangeError)
})

test("the mutable index matches Rust through namespace, subset, replace and remove operations", () => {
  expect(scope.cases).toHaveLength(26)
  expect(scope.cases.flatMap((c) => c.expected.hits)).toHaveLength(40)
  for (const { name, input, expected } of scope.cases) {
    const index = LexicalIndex.fromRecords(view(input.initial).values())
    const before = index.documentCount
    const removed = input.remove.map((id) => index.remove(id))
    for (const n of input.add) {
      const { id, content, namespace } = row(n)
      index.add(id, content, namespace)
    }
    const { query, limit, namespaces, localStats } = input
    const visible = view(input.visible)
    const hits = pairs(index.searchWith(query, limit, visible, namespaces, localStats))
    expect({ before, removed, count: index.documentCount, hits }, name).toStrictEqual(expected)
    if (!localStats)
      expect(pairs(index.search(query, limit, visible, namespaces)), name).toStrictEqual(
        expected.hits,
      )
  }
})

test("visible snapshots stay identical to a fresh index across time and mutable adapter changes", () => {
  const request = { namespace: "lab", at: 100, limit: 3, query: "alpha" }
  const original = { ...row(0), validFrom: 100, validUntil: 200 }
  const b = { ...row(1), validFrom: 101 }
  const rows = [original, b, { ...original, namespace: "private", content: "alpha alpha" }]
  const search = createBm25Ranker()
  expect(pairs(search(rows, request))).toEqual(scope.cases[9]?.expected.hits)
  expect(pairs(search(rows, { ...request, at: 101 }))).toEqual(scope.cases[0]?.expected.hits)
  expect(search(rows, { ...request, at: 200 })).toEqual([])
  expect(search(rows, { ...request, namespace: "private" })[0]?.record.namespace).toBe("private")
  expect(search(rows, request)[0]?.record).toBe(original)
  original.content = "!!!"
  expect(search(rows, request)).toEqual([])
  original.content = "alpha amber"
  expect(search(rows, request)).toStrictEqual(rankBm25(rows, request))
  expect(() => search([...rows, original], request)).toThrow(/duplicate/)
  expect(search([row(8), original], request)).toStrictEqual(rankBm25([original], request))
  expect(search([original, row(8)], request)).toStrictEqual(rankBm25([original], request))
  expect(search([], request)).toEqual([])
})

test("invalid snapshots cannot accumulate partial postings, and empty searches short-circuit", () => {
  const index = new LexicalIndex()
  const request = { namespace: "lab", query: "alpha", limit: 1, at: 100 }
  for (let i = 0; i < 32; i++) {
    const record = { id: String(i), namespace: "ns-" + i, content: "alpha" }
    expect(() => index.rank([record, record], { ...request, namespace: record.namespace })).toThrow(
      /duplicate/,
    )
  }
  expect(index.documentCount).toBe(0)
  const docs = [row(0), row(0)]
  expect(index.rank(docs, { ...request, query: "!!!" })).toEqual([])
  expect(index.rank(docs, { ...request, limit: 0 })).toEqual([])
  expect(pairs(index.rank([row(0)], request))).toEqual(scope.cases[9]?.expected.hits)
  expect(index.rank([], request)).toEqual([])
  expect(index.documentCount).toBe(0)
})
