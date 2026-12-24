import { expect, test } from "vite-plus/test"
import fixture from "../../../fixtures/golden/phase-2/sdr.json" with { type: "json" }
import { InvertedIndex } from "../src/inverted-index.ts"

test("Rust posting selection, overlap thresholds and document tie order", () => {
  expect(fixture.indexCases).toHaveLength(11)
  for (const { name, input, expected } of fixture.indexCases) {
    const query = Uint16Array.from({ length: input.length }, (_, i) => i)
    const index = new InvertedIndex()
    for (const { id, start, step } of input.records) {
      index.add(
        id,
        query.filter((bit) => bit >= start && (bit - start) % step === 0),
      )
    }
    expect(index.search(query, input.topK, input.minOverlap), name).toStrictEqual(expected)
  }
})

test("remove, re-add and clear preserve Rust's sparse bitmaps and document order", () => {
  const index = new InvertedIndex()
  const first = Uint16Array.of(0, 0, 65535)
  const all = Uint16Array.from({ length: 128 }, (_, i) => i + 1)
  const query = Uint16Array.of(...all, 65535)
  index.add("first", first)
  index.add("last", all)
  expect(index.search(first, 10, 0)).toEqual([{ id: "first", overlap: 3 }])
  expect(index.remove("first")).toBe(true)
  expect(index.remove("first")).toBe(false)
  // Bit 65535 has an empty posting. Its rarity still costs a slot.
  expect(index.search(query, 10, 0)).toEqual([{ id: "last", overlap: 127 }])
  index.add("first", all)
  expect(index.search(all, 10, 128)).toEqual([
    { id: "last", overlap: 128 },
    { id: "first", overlap: 128 },
  ])
  expect(index.removeMany(["last", "missing", "last"])).toBe(1)
  expect(index.contains("last")).toBe(false)
  expect(index.contains("first")).toBe(true)
  index.clear()
  expect(index.search(query, 10, 0)).toEqual([])
  index.add("new", all)
  expect(index.search(query, 10, 128)).toEqual([{ id: "new", overlap: 128 }])
})

test("pre-ranking retains up to ten times K, capped at 500 candidates", () => {
  const index = new InvertedIndex()
  const one = Uint16Array.of(7)
  for (let i = 0; i < 501; i++) index.add(String(i), one)
  expect(index.search(one, 0, 0)).toEqual([])
  expect(index.search(new Uint16Array(), 1, 0)).toEqual([])
  expect(index.search(one, 1, 1).map((hit) => hit.id)).toEqual([
    "0",
    "1",
    "2",
    "3",
    "4",
    "5",
    "6",
    "7",
    "8",
    "9",
  ])
  const hits = index.search(one, 100, 0)
  expect(hits).toHaveLength(500)
  expect(hits.at(-1)).toEqual({ id: "499", overlap: 1 })
})
