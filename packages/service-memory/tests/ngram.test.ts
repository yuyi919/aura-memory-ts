import { expect, test } from "vite-plus/test"
import fixture from "../../../fixtures/golden/phase-2/ngram.json" with { type: "json" }
import { minhash, NgramIndex, shingles } from "../src/ngram.ts"
import { lowercase } from "../src/lexical.ts"

test("whole-text case folding sees case-ignorable punctuation and combining marks", () => {
  expect(lowercase("AΣ\u0301B A.Σ")).toBe("aσ\u0301b a.ς")
  expect(fixture.cases.length).toBe(15)
})

function build(reverse = false) {
  const index = new NgramIndex()
  for (const [id, text] of reverse ? fixture.documents.toReversed() : fixture.documents) {
    if (!id || text === undefined) throw new Error("malformed fixture")
    index.add(id, text)
  }
  return index
}

function pairs(hits: ReturnType<NgramIndex["search"]>) {
  return hits.map((h) => [h.score, h.id])
}

test("the 128 Rust coefficients reproduce each byte shingle, signature and ranked vote", () => {
  const forward = build()
  const backward = build(true)
  for (const { input, expected } of fixture.cases) {
    const words = shingles(input.text)
    expect(words, input.text).toEqual(expected.shingles)
    const hex = Array.from(minhash(words), (n) => n.toString(16).padStart(8, "0")).join("")
    expect(hex, input.text).toBe(expected.signatureHex)
    for (const index of [forward, backward]) {
      expect(pairs(index.search(input.text, input.limit)), input.text).toEqual(expected.hits)
    }
  }
})

test("UTF-8 triples span code points, collapse punctuation and retain short inputs", () => {
  expect(shingles("你好")).toHaveLength(4)
  expect(shingles("a__\t!b")).toEqual(shingles("A B"))
  expect(shingles("é")).toHaveLength(1)
  expect(shingles("𝄞")).toEqual([])
  expect(shingles("aaaa")).toEqual(shingles("aaa"))
  expect(minhash([])).toHaveLength(0)
})

test("removing and re-adding the same ID cannot leave stale votes", () => {
  const index = build()
  const expected = fixture.maintenance
  expect(index.size).toBe(expected.before)
  expect(index.similarity("a", "c")).toBe(expected.similarity)
  index.remove("a")
  index.remove("a")
  index.remove("empty")
  expect(index.similarity("a", "c")).toBe(0)
  expect(pairs(index.search("hello world", 10))).toEqual(expected.removed)
  index.add("a", "你好世界")
  expect(pairs(index.search("你好", 10))).toEqual(expected.readded)
  expect(pairs(index.search("hello world", 10))).toEqual(expected.updated)
  expect(() => index.add("a", "other")).toThrow(/duplicate/)
})
