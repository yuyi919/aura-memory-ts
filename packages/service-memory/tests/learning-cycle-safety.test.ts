import { expect, test } from "vite-plus/test"
import cycleSeedEvidence from "../../../fixtures/golden/phase-4/learning-cycle.json" with { type: "json" }
import learningCycleIssues from "../../../fixtures/golden/phase-4/learning-cycle-issues.json" with { type: "json" }
import {
  LearnedCanonicalMap,
  previewLearningCandidates,
  previewLearningCycle,
  type LearnedMapSnapshot,
  type LearningWindow,
} from "../src/index.ts"

const reviewScope = { namespace: "lab" }
function emptyLearningState() {
  return new LearnedCanonicalMap(reviewScope).snapshot("lab")
}
function reviewWindow(at: number, key = "alpha"): LearningWindow {
  const headers = key
    ? [key, "gamma"].map((content, i) => ({
        record: { id: String(i).padStart(4, "0"), namespace: "lab", content },
        timestamp: i * 500,
        dna: "layer" + i,
        sdrIndices: [i],
        nextId: i === 0 ? "0001" : null,
      }))
    : []
  return { ...reviewScope, at, minCooccurrence: 1, headers }
}

function reviewAll(window: LearningWindow, previous: LearnedMapSnapshot) {
  return {
    ...reviewScope,
    at: window.at,
    approved: previewLearningCandidates(window).candidates,
    previousCycles: previous.totalCycles,
  }
}

for (const { issue, name, input, expected } of learningCycleIssues.cases) {
  test("Canonical learning correction " + name, () => {
    const map = new LearnedCanonicalMap(reviewScope)
    if (input.seed)
      map.seed({ ...reviewScope, at: 20, pairs: [{ token: "gamma", canonical: "alpha" }] })
    let previous = map.snapshot("lab")
    for (const [step, target] of input.targets.entries()) {
      const window = reviewWindow(1000 + step, target)
      const result = previewLearningCycle(window, previous, reviewAll(window, previous))
      const row = result.next.entries[0]
      previous = result.next
      expect(row?.canonical).toBe("alpha")
      expect(row?.observations).toBe(1)
      if (input.seed) {
        expect(row?.source).toBe("seed")
        expect(row?.confidence).toBe(Math.fround(0.8))
        expect(result.totalActive).toBe(1)
        expect(result.next.entries).toStrictEqual(map.snapshot("lab").entries)
      }
      if (target === "beta") {
        expect(result.conflicts[0]?.proposal.canonical).toBe("beta")
        expect(result.conflicts[0]?.existing.canonical).toBe("alpha")
        expect(result.confirmedPairs).toBe(0)
        expect(expected[step]?.confirmed).toBe(1)
      }
      if (issue === "UP-131" && !input.seed) {
        expect(result.totalActive).toBe(0)
        expect(result.decayedPairs).toBe(step === 0 ? 0 : 1)
      }
      if (issue === "UP-132" && step === 0) expect(result.protectedSeeds).toStrictEqual(["gamma"])
      if (issue === "UP-133") {
        expect(result.totalActive).toBe(0)
        expect(result.newPairs).toBe(1)
        expect(expected[step]?.item?.confidence).toBe("3dcccccd")
      }
    }
    if (issue === "UP-132") expect(expected.at(-1)?.item).toBe(null)
    if (issue === "UP-131") expect(expected.at(-1)?.active).toBe(1)
  })
}

function cycleBatch(at = 3000, words = ["alpha", "bravo", "charlie", "delta"]): LearningWindow {
  return {
    ...reviewScope,
    at,
    minCooccurrence: 1,
    headers: words.map((content, i) => ({
      record: { id: String(i).padStart(4, "0"), namespace: "lab", content },
      timestamp: i * 500,
      dna: "layer" + i,
      sdrIndices: [i],
      nextId: i % 2 === 0 ? String(i + 1).padStart(4, "0") : null,
    })),
  }
}

test("Eviction ties preserve previous observations, then the lower UTF-8 token", () => {
  const empty = emptyLearningState()
  const batch = cycleBatch(),
    review = reviewAll(batch, empty)
  const result = previewLearningCycle(batch, empty, { ...review, maxLearnedPairs: 1 })
  expect(result.newPairs).toBe(2)
  expect(result.evicted).toStrictEqual(["delta"])
  expect(result.next.entries[0]?.token).toBe("bravo")
  expect(
    previewLearningCycle({ ...batch, headers: [...batch.headers].reverse() }, empty, {
      ...review,
      approved: [...review.approved].reverse(),
      maxLearnedPairs: 1,
    }),
  ).toStrictEqual(result)
  const prior = previewLearningCycle(batch, empty, {
    ...review,
    approved: review.approved.slice(1),
  }).next
  const follow = cycleBatch(3001)
  const next = previewLearningCycle(follow, prior, {
    ...reviewAll(follow, prior),
    approved: review.approved.slice(0, 1),
    confidenceDecay: 1,
    maxLearnedPairs: 1,
  })
  expect(next.evicted).toStrictEqual(["bravo"])
  expect(next.next.entries).toStrictEqual(prior.entries)
  expect(next.decayedPairs).toBe(1)
  const unicode = cycleBatch(3002, ["alpha", "𐀀", "charlie", "\ue000"])
  expect(
    previewLearningCycle(unicode, empty, { ...reviewAll(unicode, empty), maxLearnedPairs: 1 })
      .evicted,
  ).toStrictEqual(["𐀀"])
})

test("Staged entries need matching approval, retain their dates and age even with no approved candidates", () => {
  const batch = cycleBatch(),
    empty = emptyLearningState()
  const review = reviewAll(batch, empty)
  const previous = previewLearningCycle(batch, empty, {
    ...review,
    approved: review.approved.slice(0, 1),
  }).next
  expect(previous.entries).toHaveLength(1)
  const follow = cycleBatch(3001)
  const declined = { ...reviewAll(follow, previous), approved: [], confidenceDecay: 0.5 }
  const aged = previewLearningCycle(follow, previous, declined)
  expect(aged.newPairs).toBe(0)
  expect(aged.confirmedPairs).toBe(0)
  expect(aged.next.entries[0]?.lastConfirmed).toBe(3000)
  expect(aged.next.entries[0]?.confidence).toBe(Math.fround(0.05))
  const renewed = previewLearningCycle(follow, previous, reviewAll(follow, previous))
  expect(renewed.next.entries[0]?.lastConfirmed).toBe(3001)
  expect(renewed.next.entries[0]?.discoveredAt).toBe(3000)
  expect(previous.entries[0]?.lastConfirmed).toBe(3000)
  const removed = previewLearningCycle(follow, previous, { ...declined, confidenceDecay: 0.49 })
  expect(removed.expired).toStrictEqual(["bravo"])
  expect(removed.decayedPairs).toBe(1)
  expect(removed.next.entries).toStrictEqual([])
})

test("Duplicate, ambiguous, unknown and partially forged reviews fail closed", () => {
  const window = reviewWindow(1000),
    empty = emptyLearningState()
  const review = reviewAll(window, empty),
    first = review.approved[0]
  if (!first) throw new Error("Expected one learning candidate")
  for (const fake of [
    { token: "other" },
    { canonical: "other" },
    { source: "multi_source" },
    { confidence: 0.1 },
    { source: "seed" },
    { extra: true },
    ...Object.entries({
      leftId: "other",
      rightId: "wrong",
      support: 2,
      tanimoto: 0.001,
      temporal: false,
      dnaLayer: true,
      timeWindow: true,
      extra: "oops",
    }).map(([key, v]) => ({ evidence: { ...first.evidence, [key]: v } })),
  ]) {
    expect(() =>
      previewLearningCycle(window, empty, {
        ...review,
        approved: [{ ...first, ...fake } as typeof first],
      }),
    ).toThrow()
  }
  expect(() =>
    previewLearningCycle(window, empty, { ...review, approved: [first, first] }),
  ).toThrow()
  const ambiguous = reviewWindow(1000, "alpha beta")
  expect(previewLearningCandidates(ambiguous).ambiguous).toHaveLength(1)
  expect(() => previewLearningCycle(ambiguous, empty, review)).toThrow()
  const changed = { ...window, headers: window.headers.map((row) => ({ ...row, dna: "same" })) }
  expect(() => previewLearningCycle(changed, empty, review)).toThrow()
  const updated = previewLearningCycle(window, empty, review).next
  const differentSource = previewLearningCycle(
    { ...changed, at: 1001 },
    updated,
    reviewAll({ ...changed, at: 1001 }, updated),
  )
  expect(differentSource.next.entries[0]?.source).toBe("multi_source")
  expect(differentSource.next.entries[0]?.confidence).toBe(0.25)
})

test("Missing state, wrong cycle or time, stale seeds, invalid budgets and incomplete windows are rejected", () => {
  const empty = emptyLearningState(),
    window = reviewWindow(1000)
  const review = reviewAll(window, empty)
  for (const patch of [
    { namespace: "else" },
    { at: 1001 },
    { previousCycles: "00" },
    { previousCycles: "1" },
    { minConfidence: NaN },
    { confidenceBoost: Infinity },
    { maxLearnedPairs: 50_001 },
    { maxLearnedPairs: 0.5 },
    { confidenceDecay: -1 },
    { approved: undefined },
  ])
    expect(() =>
      previewLearningCycle(window, empty, { ...review, ...patch } as typeof review),
    ).toThrow()
  expect(() =>
    previewLearningCycle(window, undefined as unknown as LearnedMapSnapshot, review),
  ).toThrow()
  expect(() => previewLearningCycle(window, { ...empty, namespace: "other" }, review)).toThrow()
  const next = previewLearningCycle(window, empty, review).next
  expect(() => previewLearningCycle(window, next, reviewAll(window, next))).toThrow()
  const follow = reviewWindow(1001)
  expect(() => previewLearningCycle(follow, next, reviewAll(follow, empty))).toThrow()
  const seeded = new LearnedCanonicalMap(reviewScope)
  seeded.seed({ ...reviewScope, at: 1002, pairs: [{ token: "gamma", canonical: "alpha" }] })
  expect(() => previewLearningCycle(window, seeded.snapshot("lab"), review)).toThrow()
  const many = {
    ...window,
    headers: Array.from({ length: 34 }, (_, i) => ({
      record: { id: String(i), namespace: "lab", content: "text" + i },
      timestamp: 1000,
      dna: "same",
      nextId: null,
      sdrIndices: [i],
    })),
  }
  expect(previewLearningCandidates(many).gapsFound).toBe(561)
  expect(() => previewLearningCycle(many, empty, { ...review, approved: [] })).toThrow()
})

test("Cycle preview never mutates the caller, never trusts accessors, and freezes output", () => {
  const empty = emptyLearningState(),
    window = reviewWindow(1000)
  const review = reviewAll(window, empty),
    first = review.approved[0]
  if (!first) throw new Error("Expected learning evidence")
  const copied = { ...first, evidence: { ...first.evidence } }
  const result = previewLearningCycle(window, empty, { ...review, approved: [copied] })
  copied.evidence.leftId = "changed"
  copied.canonical = "changed"
  expect(result.next.entries[0]?.canonical).toBe("alpha")
  expect(result.discovery.candidates[0]?.evidence.leftId).toBe("0000")
  for (const part of [
    result,
    result.next,
    result.next.entries,
    result.next.entries[0],
    result.discovery,
    result.evicted,
    result.expired,
    result.conflicts,
    result.protectedSeeds,
  ])
    expect(Object.isFrozen(part)).toBe(true)
  let reads = 0
  const getter = Object.defineProperty({ ...first }, "evidence", {
    get() {
      reads++
      return first.evidence
    },
  })
  for (const bad of [
    getter,
    Object.create(first),
    undefined,
    { ...first, evidence: Object.create(first.evidence) },
  ]) {
    expect(() => previewLearningCycle(window, empty, { ...review, approved: [bad] })).toThrow()
  }
  expect(reads).toBe(0)
  expect(empty.entries).toStrictEqual([])
})

test("Cycle and observation counters reject overflow before returning a snapshot", () => {
  const window = reviewWindow(1000),
    empty = emptyLearningState()
  const totalCycles = "18446744073709551615"
  expect(() =>
    previewLearningCycle(
      window,
      { ...empty, totalCycles },
      { ...reviewAll(window, empty), previousCycles: totalCycles },
    ),
  ).toThrow()
  const old = previewLearningCycle(window, empty, reviewAll(window, empty)).next
  const previous = {
    ...old,
    totalCycles: "4294967295",
    entries: old.entries.map((row) => ({ ...row, observations: 4294967295 })),
  }
  const follow = reviewWindow(1001)
  expect(() => previewLearningCycle(follow, previous, reviewAll(follow, previous))).toThrow()
  expect(
    previewLearningCycle(follow, previous, { ...reviewAll(follow, previous), approved: [] }).next
      .totalCycles,
  ).toBe("4294967296")
})

for (const { issue, sample } of cycleSeedEvidence.diagnostics) {
  test("Retain raw over-capacity diagnosis " + issue, () => {
    const { maxLearnedPairs, seeds } = sample.input
    expect(sample.expected.map((row) => row.totalActive)).toStrictEqual([2, 2, 2])
    const map = new LearnedCanonicalMap({ ...reviewScope, maxLearnedPairs })
    expect(() => map.seed({ ...reviewScope, at: 0, pairs: seeds })).toThrow()
    expect(map.snapshot("lab")).toStrictEqual(emptyLearningState())
    const raw = new LearnedCanonicalMap(reviewScope)
    raw.seed({ ...reviewScope, at: 0, pairs: seeds })
    const window = reviewWindow(1000, "")
    expect(() =>
      previewLearningCycle(window, raw.snapshot("lab"), {
        ...reviewAll(window, emptyLearningState()),
        maxLearnedPairs,
      }),
    ).toThrow()
  })
}
