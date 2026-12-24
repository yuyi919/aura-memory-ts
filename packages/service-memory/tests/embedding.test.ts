import { expect, test } from "vite-plus/test"
import golden from "../../../fixtures/golden/phase-2/embedding.json" with { type: "json" }
import { EmbeddingIndex } from "../src/embedding.ts"
import type { MemoryRecord } from "../src/generated/memory.ts"

const row = { namespace: "lab", id: "a", content: "east" }
const east = [1, 0]

test("EmbeddingStore insert outcomes and ranked f32 scores match Rust exactly", () => {
  expect(golden.cases).toHaveLength(16)
  expect(golden.cases.flatMap((c) => c.expected.accepted)).toHaveLength(32)
  expect(golden.cases.flatMap((c) => c.expected.hits)).toHaveLength(12)
  for (const { name, input, expected } of golden.cases) {
    const index = new EmbeddingIndex()
    const visible = new Map<string, MemoryRecord>()
    const accepted = input.writes.map(({ id, content, vector }) => {
      const record = { namespace: row.namespace, id, content }
      const success = index.add(record, vector)
      if (success) visible.set(id, record)
      return success
    })
    const hits = index
      .search([...visible.values()], input.query, input.limit)
      .map(({ record, score }) => ({ id: record.id, score }))
    expect({ accepted, hits }, name).toStrictEqual(expected)
  }
})

test("only current visible documents compete for top k, with metadata from this read", () => {
  const index = new EmbeddingIndex()
  const original = { ...row }
  const vector = [1, 1]
  const stronger = { ...row, id: "b" }
  expect(index.add(original, vector)).toBe(true)
  expect(index.add(stronger, east)).toBe(true)
  original.content = "stale"
  vector[0] = -1
  const other = { ...row, namespace: "other" }
  for (const hidden of [[], [original], [other], [{ ...row, id: "missing" }]]) {
    expect(index.hasVisible(hidden)).toBe(false)
    expect(index.search(hidden, east, 1)).toStrictEqual([])
  }
  const current = { ...row, validFrom: 42, tags: ["fresh"] }
  expect(index.hasVisible([{ ...row, id: "missing" }, current])).toBe(true)
  expect(index.search([current], east, 1)).toStrictEqual([
    { record: current, score: Math.fround(Math.SQRT1_2) },
  ])
  expect(index.search([current, stronger], east, 1)).toStrictEqual([{ record: stronger, score: 1 }])
  expect(index.add(original, east)).toBe(true)
  expect(index.hasVisible([current])).toBe(false)
  expect(index.search([current], east, 1)).toStrictEqual([])
  expect(index.search([original], east, 1)).toStrictEqual([{ record: original, score: 1 }])
})

test("namespaces and instances have independent dimensions and same-id vectors", () => {
  const index = new EmbeddingIndex()
  const other = { ...row, namespace: "other" }
  expect(index.add(row, east)).toBe(true)
  expect(index.add(other, [0, 0, 1])).toBe(true)
  expect(index.search([other], [0, 0, 1], 1)).toStrictEqual([{ record: other, score: 1 }])
  expect(index.search([other], east, 1)).toStrictEqual([])
  expect(index.search([row], east, 1)).toStrictEqual([{ record: row, score: 1 }])
  const separate = new EmbeddingIndex()
  expect(separate.hasVisible([row])).toBe(false)
  expect(separate.add(row, [1])).toBe(true)
  expect(index.add(row, [1])).toBe(false)
})

test("malformed vectors never replace stored data or act as valid queries", () => {
  const index = new EmbeddingIndex()
  expect(index.add(row, east)).toBe(true)
  const invalid = [[], [1], [1, NaN], [1, Infinity], [1, -Infinity], [1, Number.MAX_VALUE]]
  const sparse = [1]
  sparse.length = 2
  const inherited = sparse.slice()
  Object.setPrototypeOf(inherited, [0, 0])
  invalid.push(sparse, inherited)
  for (const value of ["0", null, false, undefined, 0n, {}, Symbol()]) {
    // A JS provider can return malformed arrays despite the TS signature.
    const vector = [1, 0]
    Object.defineProperty(vector, 1, { value })
    invalid.push(vector)
  }
  for (const vector of invalid) {
    expect(index.add({ ...row, content: "replacement" }, vector)).toBe(false)
    expect(index.search([row], vector, 1)).toStrictEqual([])
    expect(index.search([row], east, 1)).toStrictEqual([{ record: row, score: 1 }])
  }
})

test("superseded or cancelled reservations never publish or retain stale dimensions", () => {
  const index = new EmbeddingIndex()
  const first = index.reserve(row)
  const second = index.reserve(row)
  second(undefined)
  first([1, 0])
  expect(index.hasVisible([row])).toBe(false)
  const next = index.reserve(row)
  next([1, 0, 0])
  first([1, 0])
  expect(index.search([row], [1, 0, 0], 1)).toStrictEqual([{ record: row, score: 1 }])
  const gap = index.reserve(row)
  expect(index.hasVisible([row])).toBe(false)
  gap([1])
  expect(index.hasVisible([row])).toBe(false)
  expect(index.add(row, [1])).toBe(true)
})
