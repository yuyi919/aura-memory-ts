import { expect, test } from "vite-plus/test"
import fixture from "../../../fixtures/golden/phase-2/ngram-pairs.json" with { type: "json" }
import { findSimilarMemoryPairs, type MemoryRecord } from "../src/index.ts"
import { SynonymRing } from "../src/synonym.ts"
import { NgramIndex } from "../src/ngram.ts"

const namespace = "lab"

test("the Rust pair snapshots include the complete maintenance trace and query order", () => {
  expect(fixture.cases).toHaveLength(13)
  const totals = fixture.cases.reduce(
    (acc, { expected: { trace, pairs, hits } }) => ({
      steps: acc.steps + trace.length,
      pairs: acc.pairs + pairs.length,
      hits: acc.hits + hits.length,
    }),
    { steps: 0, pairs: 0, hits: 0 },
  )
  expect(totals).toEqual({ steps: 48, pairs: 29, hits: 33 })
})

for (const { name, input, expected } of fixture.cases) {
  test("Rust ngram pairs " + name, () => {
    const { steps, probe, synonyms, threshold, query, limit } = input
    const ring = new SynonymRing()
    for (const { left, right } of synonyms) ring.addPair(left, right)
    const index = new NgramIndex(synonyms)
    const records = new Map<string, MemoryRecord>()
    const trace = steps.map((step) => {
      const { id } = step
      if (step.op === "add" && "text" in step) {
        index.add(id, step.text)
        records.set(id, { id, namespace, content: step.text })
      } else if (step.op === "remove") {
        index.remove(id)
        records.delete(id)
      } else {
        throw new Error("invalid fixture step")
      }
      return { len: index.size, isEmpty: index.isEmpty(), contains: index.contains(id) }
    })
    expect({
      trace,
      expanded: synonyms.length ? ring.expand(query) : query,
      similarity: index.similarity(probe.left, probe.right),
      pairs: index.findSimilarPairs(threshold),
      hits: index.search(query, limit),
    }).toEqual(expected)
    const snapshot = Array.from(records.values())
    expect(findSimilarMemoryPairs(namespace, snapshot, threshold, synonyms)).toEqual(expected.pairs)
    expect(findSimilarMemoryPairs(namespace, snapshot.toReversed(), threshold, synonyms)).toEqual(
      expected.pairs,
    )
  })
}

const draft = {
  id: "draft",
  namespace,
  content: "Check the seals before launching the weather balloon.",
}
const final = {
  ...draft,
  id: "final",
  content: "Check the seals before launching the research balloon.",
}

test("thresholds round once to f32 and include exact matches", () => {
  const score = 91 / 128
  expect(findSimilarMemoryPairs(namespace, [draft, final], score + 2 ** -25)).toEqual([
    { left: "draft", right: "final", score },
  ])
  expect(
    findSimilarMemoryPairs(namespace, [draft, final], score + 2 ** -25 + Number.EPSILON),
  ).toEqual([])
})

test("identity and scope apply even to records with no shingles", () => {
  const skip = { ...draft, content: "?" }
  expect(() => findSimilarMemoryPairs(namespace, [skip, draft], 0)).toThrow(/duplicate/)
  expect(() => findSimilarMemoryPairs(namespace, [{ ...skip, namespace: "elsewhere" }], 0)).toThrow(
    /mixed namespaces/,
  )
  for (const value of ["", "\u0085", "\ud800"]) {
    expect(() => findSimilarMemoryPairs(value, [], 0)).toThrow()
    expect(() => findSimilarMemoryPairs(namespace, [{ ...draft, content: value }], 0)).toThrow()
    expect(() => findSimilarMemoryPairs(namespace, [], 0, [{ left: value, right: "ok" }])).toThrow()
  }
  for (const invalid of [Number.NaN, Infinity, -Infinity, -Number.MIN_VALUE, 1 + Number.EPSILON]) {
    expect(() => findSimilarMemoryPairs(namespace, [], invalid)).toThrow(/threshold/)
  }
  const extra = { ...draft, extra: 1 }
  expect(() => findSimilarMemoryPairs(namespace, [extra], 0)).toThrow()
  const alias = { left: "a", right: "b", extra: true }
  expect(() => findSimilarMemoryPairs(namespace, [], 0, [alias])).toThrow()
})

test("a full signature match does not authorize a merge or mutate any input", () => {
  const plural = { ...draft, id: "plural", content: draft.content.replace("balloon.", "balloons.") }
  const records = Object.freeze([Object.freeze(draft), Object.freeze(plural)])
  expect(findSimilarMemoryPairs(namespace, records, 1)).toEqual([
    { left: "draft", right: "plural", score: 1 },
  ])
  expect(draft.content).not.toBe(plural.content)
})

test("the optional synonym ring is snapshotted for both indexing and querying", () => {
  const alias = { left: "fast", right: "quick" }
  const index = new NgramIndex([alias])
  alias.right = "slow"
  index.add("z", "fast train quick")
  index.add("a", "fast train")
  expect(index.search("FAST train", 2)).toEqual([
    { id: "z", score: 1 },
    { id: "a", score: 1 },
  ])
  expect(index.findSimilarPairs(1)).toEqual([{ left: "a", right: "z", score: 1 }])
})
