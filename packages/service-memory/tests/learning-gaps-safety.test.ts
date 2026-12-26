import { expect, test } from "vite-plus/test"
import learningGapIssues from "../../../fixtures/golden/phase-4/learning-gap-issues.json" with { type: "json" }
import { previewLearningCandidates, type LearningHeader } from "../src/index.ts"
import { f32Hex } from "./float-fixture.ts"

const scopeForGaps = { namespace: "lab", at: 10000 }
function learnHeader(i: number, text: string): LearningHeader {
  return {
    record: { id: String(i).padStart(4, "0"), namespace: "lab", content: text },
    timestamp: i,
    dna: "group" + i,
    nextId: null,
    sdrIndices: [i],
  }
}

for (const { issue, name, input, expected } of learningGapIssues.cases) {
  test("Batch candidate diagnosis " + name, () => {
    const { n, dna, links, step, empty, minimum } = input
    const headers = Array.from({ length: n }, (_, i) => ({
      ...learnHeader(i, i === 1 ? "debit" : "credit"),
      dna: dna === "together" && i < 2 ? "same" : "group" + i,
      nextId: i === 0 && links !== "none" ? "0001" : i === 1 && links === "both" ? "0000" : null,
      timestamp: n === 3 && i === 2 ? 9999 : i * step,
      sdrIndices: empty ? [] : [i],
    }))
    const window = { ...scopeForGaps, headers, minCooccurrence: minimum }
    const result = previewLearningCandidates(window)
    expect(previewLearningCandidates({ ...window, headers: [...headers].reverse() })).toStrictEqual(
      result,
    )
    const candidate = result.candidates[0]
    switch (issue) {
      case "UP-126":
        expect(expected.cooccurrencePairs).toBe(n === 52 ? 1326 : 3825)
        expect(result.cooccurrencePairs).toBe(n === 52 ? 1325 : 3775)
        break
      case "UP-127": {
        const raw = expected.candidates[0]
        if (!candidate || !raw) throw new Error("Missing IDF evidence")
        expect(raw.source).toBe("Temporal")
        expect(candidate.source).toBe(
          name === "DNA alone"
            ? "dna_layer"
            : name === "window alone"
              ? "time_window"
              : "multi_source",
        )
        expect(f32Hex(candidate.confidence)).toBe(raw.confidence)
        expect(candidate.token).toBe(raw.token)
        expect(candidate.canonical).toBe(raw.canonical)
        expect(result.gapsFound).toBe(expected.gapsFound)
        expect(candidate.evidence.tanimoto).toBe(0)
        break
      }
      case "UP-128":
        expect(expected.gapsFound).toBe(1)
        expect(result.gapsFound).toBe(0)
        expect(result.candidates).toStrictEqual([])
        break
      case "UP-129":
        expect(expected.candidates).toHaveLength(1)
        if (dna === "distinct") {
          expect(result.gapsFound).toBe(0)
          expect(result.candidates).toStrictEqual([])
        } else {
          if (!candidate) throw new Error("Expected three signals")
          expect(candidate.evidence.support).toBe(3)
          expect(candidate.source).toBe("multi_source")
          expect(candidate.confidence).toBe(Math.fround(0.3))
        }
        break
      default:
        throw new Error("Unclassified gap")
    }
  })
}

test("One token with tied and incompatible targets is held for review", () => {
  const left = { ...learnHeader(0, "alpha beta"), nextId: "0001" }
  const right = { ...learnHeader(1, "gamma"), timestamp: 500 }
  const input = { ...scopeForGaps, minCooccurrence: 1, headers: [left, right] }
  const result = previewLearningCandidates(input)
  expect(result.gapsFound).toBe(1)
  expect(result.candidates).toStrictEqual([])
  expect(result.ambiguous.map((x) => x.token)).toStrictEqual(["gamma"])
  expect(result.ambiguous[0]?.alternatives.map((x) => x.canonical)).toStrictEqual(["alpha", "beta"])
  const flipped = { ...left, record: { ...left.record, content: "beta alpha" } }
  expect(previewLearningCandidates({ ...input, headers: [right, flipped] })).toStrictEqual(result)
})

test("Evidence is limited to one visible authorized snapshot at the supplied instant", () => {
  const left = { ...learnHeader(0, "aab"), nextId: "0001" }
  const right = learnHeader(1, "bbc")
  const batch = { ...scopeForGaps, at: 100, headers: [left, right] }
  const expected = previewLearningCandidates(batch)
  expect(expected.candidates).toHaveLength(1)
  for (const change of [{ validUntil: 100 }, { validFrom: 101 }]) {
    const hidden = { ...right, record: { ...right.record, ...change } }
    const result = previewLearningCandidates({ ...batch, headers: [left, hidden] })
    expect(result.cooccurrencePairs).toBe(0)
    expect(result.candidates).toStrictEqual([])
  }
  expect(
    previewLearningCandidates({
      ...batch,
      headers: [left, { ...right, record: { ...right.record, validFrom: 100, validUntil: 101 } }],
    }),
  ).toStrictEqual(expected)
  expect(
    previewLearningCandidates({ ...batch, headers: [left, { ...right, timestamp: 101 }] })
      .cooccurrencePairs,
  ).toBe(0)
  expect(() =>
    previewLearningCandidates({
      ...batch,
      headers: [left, { ...right, record: { ...right.record, namespace: "other", validUntil: 3 } }],
    }),
  ).toThrow()
  expect(() => previewLearningCandidates({ ...batch, headers: [left, left] })).toThrow()
  expect(
    previewLearningCandidates({ ...batch, headers: [{ ...left, nextId: left.record.id }] })
      .cooccurrencePairs,
  ).toBe(0)
})

test("The 1001-record tie has 50 temporal neighbors per source and 500 inspected gaps", () => {
  const headers = Array.from({ length: 1001 }, (_, i) => ({
    ...learnHeader(i, "alpha"),
    dna: "one-large-group",
    timestamp: 8,
  }))
  const window = { ...scopeForGaps, minCooccurrence: 1, headers }
  const report = previewLearningCandidates(window)
  expect(report.cooccurrencePairs).toBe(48775)
  expect(report.gapsFound).toBe(48775)
  expect(report.inspected).toHaveLength(500)
  expect(report.inspected[0]).toStrictEqual({
    leftId: "0000",
    rightId: "0001",
    support: 1,
    tanimoto: 0,
    dnaLayer: false,
    timeWindow: true,
    temporal: false,
  })
  expect(report.inspected[499]?.leftId).toBe("0009")
  expect(report.inspected[499]?.rightId).toBe("0059")
  expect(report.candidates).toStrictEqual([])
  expect(previewLearningCandidates({ ...window, headers: [...headers].reverse() })).toStrictEqual(
    report,
  )
})

test("Malformed inputs and invalid SDR coordinates cannot alter frequency or shrink a denominator", () => {
  const first = learnHeader(0, "first")
  for (const header of [
    { ...first, sdrIndices: [1, 1] },
    { ...first, sdrIndices: [2, 1] },
    { ...first, sdrIndices: [-1] },
    { ...first, sdrIndices: [65536] },
    { ...first, sdrIndices: [1.5] },
    { ...first, dna: " " },
    { ...first, nextId: "\0" },
    { ...first, timestamp: NaN },
    { ...first, record: { ...first.record, content: "\udfff" } },
    { ...first, record: { ...first.record, validFrom: 2, validUntil: 2 } },
  ]) {
    expect(() => previewLearningCandidates({ ...scopeForGaps, headers: [header] })).toThrow()
  }
  const base = { ...scopeForGaps, headers: [first] }
  for (const change of [
    { minCooccurrence: 0 },
    { minCooccurrence: 2 ** 32 },
    { maxTokensPerRecord: 501 },
    { minTokenLength: 0 },
    { maxSdrTanimotoForGap: 1.1 },
    { maxSdrTanimotoForGap: NaN },
    { at: Infinity },
    { temporalWindowSecs: -0.01 },
    { scope: "untrusted" },
  ]) {
    expect(() => previewLearningCandidates({ ...base, ...change })).toThrow()
  }
})

test("Input lists, nested records and tag arrays must be plain data", () => {
  const first = learnHeader(0, "first")
  const sparse: number[] = []
  sparse.length = 1
  let called = 0
  const tags = ["valid"]
  Object.defineProperty(tags, 0, {
    get() {
      called++
      return "other"
    },
  })
  for (const header of [
    { ...first, sdrIndices: sparse },
    {
      ...first,
      get sdrIndices() {
        called++
        return [1]
      },
    },
    {
      ...first,
      record: {
        ...first.record,
        get content() {
          called++
          return "other"
        },
      },
    },
    { ...first, record: { ...first.record, tags } },
  ]) {
    expect(() => previewLearningCandidates({ ...scopeForGaps, headers: [header] })).toThrow()
  }
  expect(called).toBe(0)
})

test("IDF statistics exclude expired and future evidence before comparing the two endpoints", () => {
  const pair = [
    { ...learnHeader(0, "CREDIT"), dna: "account", nextId: "0001" },
    { ...learnHeader(1, "DEBIT"), dna: "account" },
  ]
  const current = previewLearningCandidates({ ...scopeForGaps, headers: pair })
  expect(current.candidates[0]?.confidence).toBe(Math.fround(0.3))
  const extra = { ...learnHeader(2, "credit"), timestamp: 999 }
  const withThird = previewLearningCandidates({ ...scopeForGaps, headers: [...pair, extra] })
  expect(f32Hex(withThird.candidates[0]?.confidence ?? 0)).toBe("3de2c1bb")
  for (const record of [
    { ...extra.record, validUntil: 10000 },
    { ...extra.record, validFrom: 10001 },
  ]) {
    expect(
      previewLearningCandidates({ ...scopeForGaps, headers: [...pair, { ...extra, record }] }),
    ).toStrictEqual(current)
  }
  expect(Object.isFrozen(current)).toBe(true)
  expect(Object.isFrozen(current.candidates)).toBe(true)
  expect(Object.isFrozen(current.candidates[0])).toBe(true)
  expect(Object.isFrozen(current.candidates[0]?.evidence)).toBe(true)
})

test("Token direction is determined by record id in UTF-8 order when frequencies tie", () => {
  const late = learnHeader(1, "天"),
    early = learnHeader(0, "地")
  const headers = [
    { ...early, record: { ...early.record, id: "\u{10000}" }, nextId: "\ue000" },
    { ...late, record: { ...late.record, id: "\ue000" } },
  ]
  const result = previewLearningCandidates({ ...scopeForGaps, headers })
  expect(result.candidates[0]?.token).toBe("地")
  expect(result.candidates[0]?.canonical).toBe("天")
  expect(result.candidates[0]?.evidence.leftId).toBe("\ue000")
  expect(result.candidates[0]?.evidence.rightId).toBe("\u{10000}")
})

test("Full support outranks an equally recent weak record without creating two targets", () => {
  const first = { ...learnHeader(0, "alpha"), nextId: "0002", dna: "abc" }
  const second = { ...learnHeader(1, "beta"), nextId: "0002" }
  const target = { ...learnHeader(2, "gamma"), dna: "abc" }
  const result = previewLearningCandidates({ ...scopeForGaps, headers: [second, target, first] })
  expect(result.gapsFound).toBe(2)
  expect(result.inspected.map((gap) => gap.support)).toStrictEqual([3, 2])
  expect(result.ambiguous).toStrictEqual([])
  expect(result.candidates[0]?.canonical).toBe("alpha")
  expect(result.candidates[0]?.confidence).toBe(Math.fround(0.3))
})
