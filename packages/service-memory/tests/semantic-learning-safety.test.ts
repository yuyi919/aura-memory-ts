import { expect, test } from "vite-plus/test"
import learningFaults from "../../../fixtures/golden/phase-4/semantic-learning-issues.json" with { type: "json" }
import { WordPairLearner, type SynonymPair } from "../src/index.ts"

const labWords = { namespace: "lab", known: [] }
const firstCoactivation = { namespace: "lab", left: ["credit"], right: ["debit"] }
function proposal(left: string, right: string, observations: number) {
  return { pair: { left, right }, observations }
}

for (const { name, issue, input, expected } of learningFaults.cases) {
  test("Semantic learner correction " + name, () => {
    const { left, right, known, times, minCooccurrence, maxPairs } = input
    const learner = new WordPairLearner({ namespace: "lab", minCooccurrence, maxPairs })
    const vocabulary: SynonymPair[] = []
    if (known) {
      const [a, b] = known
      if (!a || !b) throw new Error("Incomplete existing pair")
      vocabulary.push({ left: a, right: b })
    }
    for (let n = 0; n < times; n++) learner.observe({ namespace: "lab", left, right })
    const result = learner.preview({ namespace: "lab", known: vocabulary })
    expect(result.cycle).toBe("1")
    switch (issue) {
      case "UP-118":
        expect(expected.injected).toBe(1)
        expect(result.proposals).toStrictEqual([])
        expect(result.trackedPairs).toBe(1)
        break
      case "UP-119":
        expect(result.limited).toBe(true)
        expect(result.trackedPairs).toBe(maxPairs)
        expect(result.proposals).toStrictEqual(
          name === "overflow with strong edges" ? [proposal("alpha", "bravo", 1)] : [],
        )
        expect(expected.tracked).toBe(name === "zero capacity" ? 1 : minCooccurrence === 1 ? 4 : 0)
        break
      case "UP-120":
        expect(expected.injected).toBe(1)
        expect(result.proposals).toStrictEqual([proposal("north", "south", 3)])
        const configured = {
          namespace: "lab",
          minCooccurrence,
          maxPairs,
          minOverlap: input.minOverlap,
        }
        expect(() => new WordPairLearner(configured)).toThrow()
        break
      case "UP-121":
        expect(expected.injected).toBe(name === "known left" ? 0 : 1)
        expect(result.proposals).toStrictEqual([])
        expect(result.limited).toBe(false)
        break
      default:
        throw new Error("Unclassified learning issue")
    }
  })
}

test("Per-observation support deduplicates repeated words and reversed roles", () => {
  const learner = new WordPairLearner({ namespace: "lab" })
  learner.observe({
    namespace: "lab",
    left: ["credit", "debit", "credit"],
    right: ["DEBIT", "credit"],
  })
  learner.observe({ ...firstCoactivation, left: ["debit"], right: ["CREDIT"] })
  expect(learner.preview(labWords).proposals).toStrictEqual([])
  learner.observe(firstCoactivation)
  expect(learner.preview(labWords)).toStrictEqual({
    namespace: "lab",
    cycle: "2",
    trackedPairs: 1,
    limited: false,
    proposals: [proposal("credit", "debit", 3)],
  })
})

test("Higher support wins independent of word and observation order within capacity", () => {
  for (const order of [true, false]) {
    const learner = new WordPairLearner({ namespace: "lab" })
    const history = [...Array<string>(3).fill("approach"), ...Array<string>(9).fill("apply")]
    for (const word of order ? history : history.reverse()) {
      learner.observe({
        namespace: "lab",
        left: order ? [word] : ["ANCHOR"],
        right: order ? ["anchor"] : [word],
      })
    }
    const result = learner.preview(labWords)
    expect(result.proposals).toStrictEqual([proposal("anchor", "apply", 9)])
    expect(result.trackedPairs).toBe(2)
    const known = [{ left: "OTHER", right: "APPLY" }]
    expect(learner.preview({ namespace: "lab", known }).proposals).toStrictEqual([
      proposal("anchor", "approach", 3),
    ])
    expect(known).toStrictEqual([{ left: "OTHER", right: "APPLY" }])
    expect(learner.preview(labWords).proposals).toStrictEqual(result.proposals)
  }
})

test("UTF-8 ties protect both endpoints and support disjoint winners", () => {
  const learner = new WordPairLearner({ namespace: "lab", minCooccurrence: 1 })
  learner.observe({ namespace: "lab", left: ["\u{10000}", "\ue000"], right: ["begin"] })
  learner.observe({ namespace: "lab", left: ["omega"], right: ["alpha", "delta"] })
  learner.observe({ namespace: "lab", left: ["one"], right: ["two"] })
  expect(learner.preview(labWords).proposals).toStrictEqual([
    proposal("alpha", "omega", 1),
    proposal("begin", "\ue000", 1),
    proposal("one", "two", 1),
  ])
})

test("No approval, persistence or mutable alias is implicit", () => {
  const learner = new WordPairLearner({ namespace: "lab", minCooccurrence: 1 })
  const words = ["debit"]
  learner.observe({ ...firstCoactivation, right: words })
  words[0] = "new"
  const result = learner.preview(labWords)
  expect(Object.isFrozen(result.proposals)).toBe(true)
  expect(Object.isFrozen(result.proposals[0]?.pair)).toBe(true)
  expect(Object.isFrozen(result.proposals[0])).toBe(true)
  expect(Object.isFrozen(result)).toBe(true)
  expect(learner.preview(labWords).proposals).toStrictEqual([proposal("credit", "debit", 1)])
  expect(
    learner.preview({ namespace: "lab", known: [{ left: "credit", right: "debit" }] }).proposals,
  ).toStrictEqual([])
})

test("Keys preserve arbitrary separators and never invent an all-blank vocabulary item", () => {
  const learner = new WordPairLearner({ namespace: "lab", minCooccurrence: 1 })
  learner.observe({ namespace: "lab", left: ["aab\0bbc", "    "], right: ["ccd"] })
  learner.observe({ namespace: "lab", left: ["aab"], right: ["bbc\0ccd"] })
  expect(learner.preview(labWords).proposals).toStrictEqual([
    proposal("aab", "bbc\0ccd", 1),
    proposal("aab\0bbc", "ccd", 1),
  ])
})

test("Admission rejects an oversized product before updating retained support", () => {
  const learner = new WordPairLearner({ namespace: "lab", minCooccurrence: 1 })
  const right = Array.from({ length: 10000 }, (_, i) => "word" + i)
  learner.observe({ namespace: "lab", left: ["one", "ONE"], right })
  const full = learner.preview(labWords)
  expect(full.trackedPairs).toBe(10000)
  expect(full.limited).toBe(false)
  expect(() =>
    learner.observe({ namespace: "lab", left: ["one"], right: [...right, "too-many"] }),
  ).toThrow()
  expect(learner.preview(labWords).proposals).toStrictEqual(full.proposals)
  learner.observe({ namespace: "lab", left: ["one"], right: ["word9999", "aaa"] })
  const limited = learner.preview(labWords)
  expect(limited.trackedPairs).toBe(10000)
  expect(limited.limited).toBe(true)
  expect(limited.proposals).toStrictEqual([proposal("one", "word9999", 2)])
})

test("Reject invalid settings and undeclared knobs", () => {
  for (const config of [
    { namespace: "" },
    { namespace: "\udfff" },
    { namespace: "lab\0" },
    { namespace: "lab", maxPairs: -1 },
    { namespace: "lab", maxPairs: 10001 },
    { namespace: "lab", minCooccurrence: 0 },
    { namespace: "lab", minCooccurrence: 1.5 },
    { namespace: "lab", minCooccurrence: 2 ** 53 },
    { namespace: "lab", minCooccurrence: Infinity },
    { namespace: "lab", min_overlap: 0.2 },
  ])
    expect(() => new WordPairLearner(config)).toThrow()
})

test("Rejected observations and previews leave support and cycles unchanged", () => {
  const learner = new WordPairLearner({ namespace: "lab", minCooccurrence: 1 })
  let calls = 0
  const accessor = {
    get left() {
      calls++
      return ["credit"]
    },
    right: ["debit"],
    namespace: "lab",
  }
  const trap = ["ok"]
  Object.defineProperty(trap, 0, {
    get() {
      calls++
      return "credit"
    },
  })
  const sparse: string[] = []
  sparse.length = 2
  for (const left of [["credit", "\ud800"], sparse, trap]) {
    expect(() => learner.observe({ ...firstCoactivation, left })).toThrow()
  }
  expect(() => learner.observe(accessor)).toThrow()
  expect(() => learner.observe({ ...firstCoactivation, namespace: "elsewhere" })).toThrow()
  expect(() => learner.preview({ ...labWords, namespace: "elsewhere" })).toThrow()
  for (const pair of [
    { left: " ", right: "foo" },
    { left: "\ud800", right: "bar" },
    {
      get left() {
        calls++
        return "abc"
      },
      right: "abc",
    },
  ]) {
    expect(() => learner.preview({ namespace: "lab", known: [pair] })).toThrow()
  }
  expect(calls).toBe(0)
  expect(learner.preview(labWords)).toStrictEqual({
    namespace: "lab",
    cycle: "1",
    trackedPairs: 0,
    limited: false,
    proposals: [],
  })
})

test("Full tables admit stronger pairs, update retained counts and never revive evicted evidence", () => {
  const learner = new WordPairLearner({ namespace: "lab", minCooccurrence: 1, maxPairs: 2 })
  function add(left: string, right: string) {
    learner.observe({ namespace: "lab", left: [left], right: [right] })
  }
  add("bravo", "charlie")
  add("delta", "echo")
  add("foxtrot", "golf")
  add("delta", "echo")
  add("alfa", "zulu")
  add("bravo", "charlie")
  add("foxtrot", "golf")
  const snapshot = learner.preview(labWords)
  expect(snapshot.limited).toBe(true)
  expect(snapshot.trackedPairs).toBe(2)
  expect(snapshot.proposals).toStrictEqual([
    proposal("delta", "echo", 2),
    proposal("alfa", "zulu", 1),
  ])
  add("alfa", "zulu")
  add("aaa", "aaa2")
  expect(learner.preview(labWords).proposals).toStrictEqual([
    proposal("alfa", "zulu", 2),
    proposal("delta", "echo", 2),
  ])
})

test("Saturated streams match a full recount of retained edges over 3,500 previews", () => {
  const namespace = "sequential"
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
  for (const maxPairs of [0, 1, 2, 4, 10, 20, 200]) {
    const learner = new WordPairLearner({ namespace, minCooccurrence: 1, maxPairs })
    let rng = 9
    function next() {
      rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0
      return rng
    }
    const words = () => Array.from({ length: next() >>> 29 }, () => "t_" + String(next() >>> 28))
    let counts = new Map<string, number>()
    for (let n = 0; n < 500; n++) {
      const left = words(),
        right = words()
      const rows = new Set(
        left.flatMap((a) => right.map((b) => (a === b ? "" : [a, b].sort(cmp).join("|")))),
      )
      for (const edge of rows) if (edge) counts.set(edge, (counts.get(edge) ?? 0) + 1)
      const ranked = Array.from(counts, ([key, observations]) => {
        const [a, b] = key.split("|")
        if (!a || !b) throw new Error("Malformed probe key")
        return { key, a, b, observations }
      })
        .sort((x, y) => y.observations - x.observations || cmp(x.a, y.a) || cmp(x.b, y.b))
        .slice(0, maxPairs)
      counts = new Map(ranked.map((row) => [row.key, row.observations]))
      const proposals = [],
        used = new Set<string>()
      for (const { a, b, observations } of ranked) {
        if (used.has(a) || used.has(b)) continue
        proposals.push(proposal(a, b, observations))
        used.add(a)
        used.add(b)
      }
      learner.observe({ namespace, left, right })
      const result = learner.preview({ namespace, known: [] })
      expect(result.trackedPairs).toBe(counts.size)
      expect(result.proposals).toStrictEqual(proposals)
    }
  }
})

test("The host prototype cannot bypass known-word protection or change new observations", () => {
  const known = { namespace: "lab", known: [{ left: "apple", right: "grape" }] }
  const event = { namespace: "lab", left: ["apple"], right: ["banana"] }
  const learner = new WordPairLearner({ namespace: "lab", minCooccurrence: 1 })
  learner.observe(event)
  const shadowed = new WordPairLearner({ namespace: "lab", minCooccurrence: 1 })
  const key = "97"
  expect(Object.hasOwn(Object.prototype, key)).toBe(false)
  let review
  try {
    Object.defineProperty(Object.prototype, key, { configurable: true, writable: true, value: "x" })
    review = learner.preview(known)
    shadowed.observe(event)
  } finally {
    Reflect.deleteProperty(Object.prototype, key)
  }
  expect(review.proposals).toStrictEqual([])
  expect(shadowed.preview(labWords).proposals).toStrictEqual([proposal("apple", "banana", 1)])
})

test("Looking up unmapped Unicode scalars never invokes inherited getters", () => {
  const key = "128049"
  expect(Object.hasOwn(Object.prototype, key)).toBe(false)
  const learner = new WordPairLearner({ namespace: "lab", minCooccurrence: 1 })
  let reads = 0
  try {
    Object.defineProperty(Object.prototype, key, {
      configurable: true,
      get() {
        reads++
        return "wrong"
      },
    })
    learner.observe({ namespace: "lab", left: ["🐱"], right: ["cat"] })
  } finally {
    Reflect.deleteProperty(Object.prototype, key)
  }
  expect(reads).toBe(0)
  expect(learner.preview(labWords).proposals).toStrictEqual([proposal("cat", "🐱", 1)])
})
