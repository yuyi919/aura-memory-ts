import { expect, test } from "vite-plus/test"
import {
  assessCausalEvidence,
  previewCognitiveRerank,
  type MemoryRecord,
  type PolicyHint,
  type PolicyActionKind,
  type CausalPattern,
  type ConceptCandidate,
  type RerankEvidence,
} from "../src/index.ts"
import { f32Hex, readF32 } from "./float-fixture.ts"
import { beliefPage } from "./rerank-page.ts"
import signalOracle from "../../../fixtures/golden/phase-4/rerank-signals.json" with { type: "json" }
import rankProblems from "../../../fixtures/golden/phase-4/rerank-issues.json" with { type: "json" }

const signalScope = { namespace: "ops", at: 500 }
function conceptRow(
  id: string,
  strength: number,
  recordIds: readonly string[],
  state: ConceptCandidate["state"] = "stable",
): ConceptCandidate {
  return {
    namespace: "ops",
    id,
    key: "ops:fact:" + id,
    semanticType: "fact",
    beliefIds: ["a", "b"],
    recordIds,
    unverifiedBeliefIds: [],
    tags: [],
    coreTerms: ["core"],
    shellTerms: [],
    supportMass: 1,
    confidence: 0.8,
    stability: 3,
    cohesion: 1,
    abstractionScore: strength,
    state,
  }
}
function signalPattern(
  id: string,
  strength: number,
  causeRecordIds: readonly string[],
  effectRecordIds: readonly string[],
): CausalPattern {
  const evidence = {
    explicitSupport: Math.max(2, causeRecordIds.length, effectRecordIds.length),
    temporalSupport: 0,
    temporalWindows: 0,
    competingSupport: 0,
    competingOutcomes: 0,
    effectSignatures: 1,
    signals: { positive: 0, negative: 0 },
    normalizedLift: 0.8,
    strength,
  }
  return {
    id,
    key: "ops:causal:" + id,
    namespace: "ops",
    causeBeliefId: null,
    effectBeliefId: null,
    causeRecordIds,
    effectRecordIds,
    score: {
      evidence,
      assessment: assessCausalEvidence(evidence),
      temporalConsistency: 0.9,
      outcomeStability: 0.85,
    },
  }
}
function signalHint(
  id: string,
  actionKind: PolicyActionKind,
  causeRecordIds: readonly string[],
  supportingRecordIds: readonly string[],
  state: PolicyHint["state"] = "Stable",
  policyStrength = Math.fround(0.82),
): PolicyHint {
  return {
    namespace: "ops",
    id,
    key: "ops:hint:" + id,
    domain: "deploy",
    actionKind,
    recommendation: "example",
    causeRecordIds,
    supportingRecordIds,
    triggerCausalIds: ["c-" + id],
    triggerConceptIds: [],
    triggerBeliefIds: [],
    confidence: 0.8,
    utilityScore: 0.6,
    riskScore: 0.7,
    policyStrength,
    state,
    lastUpdated: signalScope.at,
    evidenceSourceFloor: "recorded",
  }
}
function replaySignals(rows: readonly { id: string; content: string; score: string }[]) {
  const hits = rows.map(({ id, content, score }) => ({
    record: { id, namespace: "ops", content },
    score: readF32(score),
  }))
  const records: MemoryRecord[] = hits.map((row) => row.record)
  return { hits, records }
}
function summarizeSignals(rows: readonly { record: MemoryRecord; score: number }[]) {
  return rows.map(({ record: { id, content }, score }) => ({ id, content, score: f32Hex(score) }))
}
function signalCausal(...patterns: CausalPattern[]): NonNullable<RerankEvidence["causal"]> {
  return { mode: "StrictRepeatedWindows", patterns }
}

for (const { issue, name, input, expected } of rankProblems.cases) {
  test(issue + " effect-side only " + name, () => {
    const { hits, records } = replaySignals(input.hits)
    const causal = signalCausal(
      signalPattern("c", readF32(input.strength), ["r1", "r2"], ["r0", "r3"]),
    )
    const result = previewCognitiveRerank({ ...signalScope, records, causal }, hits, 5)
    expect(expected.hits).toStrictEqual(input.hits)
    expect(expected.reason).toBe("no causal coverage")
    expect(expected.coverage).toBe(f32Hex(0))
    expect(result.reports[0]?.coverage).toBe(Math.fround(2 / 5))
    expect(result.reports[0]?.wasApplied).toBe(true)
    const expectedScores = hits.map(({ score, record }) =>
      ["r0", "r3"].includes(record.id) ? Math.fround(score * Math.fround(1.015)) : score,
    )
    expect(result.hits.map((hit) => hit.score)).toStrictEqual(expectedScores)
  })
}

for (const { issue, name, input, expected } of rankProblems.overlap) {
  test(issue + " " + name, () => {
    const { hits, records } = replaySignals(input.hits)
    const hints = [
      signalHint("p", "Prefer", ["r2"], ["r0", "r2"]),
      signalHint("a", "Avoid", ["r3"], ["r0", "r3"]),
    ]
    const result = previewCognitiveRerank({ ...signalScope, records, hints }, hits, 5)
    expect(
      previewCognitiveRerank({ ...signalScope, records, hints: hints.toReversed() }, hits, 5),
    ).toStrictEqual(result)
    expect(expected.map((row) => row.hits[0]?.score)).toStrictEqual(["3f7d70a4", "3f828f5c"])
    expect(summarizeSignals(result.hits)).toStrictEqual(expected[0]?.hits)
    expect(result.reports[0]?.averageMultiplier).toBe(readF32(expected[0]?.average ?? ""))
    expect(result.reports[0]?.coverage).toBe(Math.fround(3 / 5))
  })
}
for (const { issue, name, input, expected } of rankProblems.shifts) {
  test(issue + " bound " + name, () => {
    const { hits, records } = replaySignals(input.hits)
    const first = ["r0", "r1", "r2", "r3"],
      second = ["r4", "r5", "r6", "r7"]
    const signal =
      name === "two-avoids"
        ? {
            hints: [
              signalHint("a", "Avoid", ["r0"], ["r0", "r1"]),
              signalHint("b", "Avoid", ["r2"], ["r1", "r2"]),
            ],
          }
        : name === "concept"
          ? { concepts: [conceptRow("x", Math.fround(0.8), second)] }
          : name === "causal"
            ? { causal: signalCausal(signalPattern("c", Math.fround(0.8), first, second)) }
            : {
                hints: [
                  signalHint("p", "Prefer", ["r4"], second),
                  signalHint("a", "Avoid", ["r0"], first),
                ],
              }
    const result = previewCognitiveRerank({ ...signalScope, records, ...signal }, hits, 4)
    expect([expected.up, expected.down]).toStrictEqual([4, name === "two-avoids" ? 2 : 4])
    const report = result.reports[0]
    expect(report?.layer).toBe(name === "two-avoids" ? "policy" : name)
    expect([report?.maxUpShift, report?.maxDownShift]).toStrictEqual([2, 2])
    const raw = new Map(expected.hits.map((row) => [row.id, row.score]))
    for (const [i, hit] of result.hits.entries()) {
      expect(f32Hex(hit.score)).toBe(raw.get(hit.record.id))
      expect(Math.abs(i - Number(hit.record.id.slice(1))) <= 2).toBe(true)
      raw.delete(hit.record.id)
    }
    expect(raw.size).toBe(0)
  })
}

type SignalInput = (typeof signalOracle.cases)[number]["input"]
function signalPage(input: SignalInput, reversed: boolean) {
  const { hits, evidence } = beliefPage(input.hits, signalScope.namespace)
  const concepts = input.concepts.map(({ id, strength, recordIds, state }) => {
    if (state !== "stable" && state !== "candidate" && state !== "rejected")
      throw new Error("Unknown concept state")
    return conceptRow(id, readF32(strength), recordIds, state)
  })
  const patterns = input.patterns.map(
    ({ id, strength, causeRecordIds, effectRecordIds, state }) => {
      const p = signalPattern(id, readF32(strength), causeRecordIds, effectRecordIds)
      expect(p.score.assessment.state).toBe(state)
      return p
    },
  )
  const hints = input.hints.map(
    ({ id, strength, actionKind, state, causeRecordIds, supportingRecordIds }) => {
      if (
        actionKind !== "Prefer" &&
        actionKind !== "Recommend" &&
        actionKind !== "Warn" &&
        actionKind !== "Avoid" &&
        actionKind !== "VerifyFirst"
      )
        throw new Error("Unknown action")
      if (
        state !== "Stable" &&
        state !== "Candidate" &&
        state !== "Suppressed" &&
        state !== "Rejected"
      )
        throw new Error("Unknown hint state")
      return signalHint(
        id,
        actionKind,
        causeRecordIds,
        supportingRecordIds,
        state,
        readF32(strength),
      )
    },
  )
  const ordered = <T>(rows: readonly T[]) => (reversed ? rows.toReversed() : rows)
  const enabled = (name: string) => input.layers.includes(name)
  return previewCognitiveRerank(
    {
      ...signalScope,
      records: ordered(evidence.records),
      ...(enabled("belief") ? { beliefs: ordered(evidence.beliefs) } : {}),
      ...(enabled("concept") ? { concepts: ordered(concepts) } : {}),
      ...(enabled("causal") ? { causal: signalCausal(...ordered(patterns)) } : {}),
      ...(enabled("policy") ? { hints: ordered(hints) } : {}),
    },
    hits,
    input.topK,
  )
}

for (const { name, input, expected } of signalOracle.cases) {
  test("Rust cognitive layers " + name, () => {
    const result = signalPage(input, false)
    expect({
      hits: result.hits.map(({ record, score }) => ({ id: record.id, score: f32Hex(score) })),
      reports: result.reports.map(({ averageMultiplier, coverage, topKOverlap, ...rest }) => ({
        ...rest,
        averageMultiplier: f32Hex(averageMultiplier),
        coverage: f32Hex(coverage),
        topKOverlap: f32Hex(topKOverlap),
      })),
    }).toStrictEqual(expected)
    expect(signalPage(input, true)).toStrictEqual(result)
  })
}

function probes(scar?: string) {
  const records = ["a", "b", "c", "d", "e"].map((id) => ({
    namespace: signalScope.namespace,
    id,
    content: id,
    ...(id === scar ? { tags: ["consequence-support", "consequence-refute"] } : {}),
  }))
  const hits = records.map((record, i) => ({ record, score: Math.fround(1 - i / 10) }))
  const item = conceptRow("concept", 0.9, ["a", "b"])
  const pattern = signalPattern("pattern", 0.8, ["b", "c"], ["a", "d"])
  const hint = signalHint("hint", "Prefer", ["b"], ["b", "d"])
  function rank(signals: Partial<RerankEvidence>) {
    return previewCognitiveRerank({ ...signalScope, records, ...signals }, hits, 4)
  }
  return { rank, item, pattern, hint }
}

test("Validate every enabled layer before short-circuiting or selecting the page", () => {
  const { rank, item, pattern, hint } = probes()
  for (const invalid of [{ namespace: "else" }, { id: "" }, { key: " " }]) {
    expect(() => rank({ concepts: [{ ...item, ...invalid }] })).toThrow()
    expect(() => rank({ causal: signalCausal({ ...pattern, ...invalid }) })).toThrow()
    expect(() => rank({ hints: [{ ...hint, ...invalid }] })).toThrow()
  }
  for (const changes of [{ key: "other" }, { id: "other" }]) {
    expect(() => rank({ concepts: [item, { ...item, ...changes }] })).toThrow()
    expect(() => rank({ causal: signalCausal(pattern, { ...pattern, ...changes }) })).toThrow()
    expect(() => rank({ hints: [hint, { ...hint, ...changes }] })).toThrow()
  }
  for (const ids of [[], ["absent"], ["b", "b"]]) {
    expect(() => rank({ concepts: [{ ...item, recordIds: ids }] })).toThrow()
    expect(() => rank({ causal: signalCausal({ ...pattern, causeRecordIds: ids }) })).toThrow()
    expect(() => rank({ causal: signalCausal({ ...pattern, effectRecordIds: ids }) })).toThrow()
    expect(() => rank({ hints: [{ ...hint, supportingRecordIds: ids }] })).toThrow()
    expect(() => rank({ hints: [{ ...hint, causeRecordIds: ids }] })).toThrow()
  }
  expect(() => rank({ concepts: [{ ...item, beliefIds: [] }] })).toThrow()
  expect(() => rank({ concepts: [{ ...item, abstractionScore: 0.5 }] })).toThrow()
})

test("Recompute causal state with the declared mode and validate both endpoints", () => {
  const { rank, pattern } = probes()
  for (const patch of [
    { causeRecordIds: ["a"] },
    { causeRecordIds: ["b", "c", "e"] },
    { causeBeliefId: "B", effectBeliefId: "B" },
    { score: { ...pattern.score, assessment: { ...pattern.score.assessment, support: 20 } } },
    { score: { ...pattern.score, evidence: { ...pattern.score.evidence, strength: 0.3 } } },
    { score: { ...pattern.score, temporalConsistency: Infinity } },
  ])
    expect(() => rank({ causal: signalCausal({ ...pattern, ...patch }) })).toThrow()
  const evidence = {
    ...pattern.score.evidence,
    explicitSupport: 1,
    temporalWindows: 1,
    temporalSupport: 1,
  }
  const single = {
    ...pattern,
    score: {
      ...pattern.score,
      evidence,
      assessment: assessCausalEvidence(evidence, "ExplicitTrusted"),
    },
  }
  expect(() => rank({ causal: signalCausal(single) })).toThrow()
  expect(
    rank({ causal: { mode: "ExplicitTrusted", patterns: [single] } }).reports[0]?.wasApplied,
  ).toBe(true)
})

test("Never promote stale, ungrounded, low-trust or conflicting policy metadata", () => {
  const { rank, hint } = probes()
  for (const patch of [
    { lastUpdated: signalScope.at - 1 },
    { causeRecordIds: ["e"] },
    { recommendation: " " },
    { policyStrength: 0.6 },
    { riskScore: -1 },
    { triggerCausalIds: [] },
    { triggerConceptIds: ["q", "q"] },
    { triggerBeliefIds: [""] },
    { evidenceSourceFloor: "generated" },
    { evidenceSourceFloor: "other" },
  ])
    expect(() => rank({ hints: [{ ...hint, ...patch }] })).toThrow()
  const rows: PolicyHint[] = [
    { ...hint, actionKind: "VerifyFirst", evidenceSourceFloor: "generated" },
    signalHint("avoided", "Avoid", ["b"], ["b", "d"], "Suppressed"),
  ]
  expect(rank({ hints: rows }).reports[0]?.skipReason).toBe("no policy coverage")
})

test("Read signal fields and list elements only from data properties", () => {
  const { rank, item, pattern, hint } = probes()
  let calls = 0
  const getter = () => {
    calls++
    return "b"
  }
  const ids = Object.defineProperty(["b"], "0", { get: getter })
  expect(() => rank({ concepts: [{ ...item, recordIds: ids }] })).toThrow()
  expect(() => rank({ concepts: [Object.create(item)] })).toThrow()
  expect(() =>
    rank({
      causal: signalCausal({
        ...pattern,
        score: {
          ...pattern.score,
          evidence: Object.defineProperty({ ...pattern.score.evidence }, "strength", {
            get: getter,
          }),
        },
      }),
    }),
  ).toThrow()
  expect(() =>
    rank({ hints: [Object.defineProperty({ ...hint }, "actionKind", { get: getter })] }),
  ).toThrow()
  expect(() => rank({ hints: [{ ...hint, causeRecordIds: ids }] })).toThrow()
  expect(calls).toBe(0)
})

test("Highest boost applies once, including overlaps with a corrected causal candidate", () => {
  const { rank, pattern } = probes()
  const candidate = signalPattern("strong", 0.65, ["c", "e"], ["a", "b"])
  const result = rank({ causal: signalCausal(candidate, pattern) })
  expect(rank({ causal: signalCausal(pattern, candidate) })).toStrictEqual(result)
  expect(result.reports[0]?.coverage).toBe(Math.fround(0.8))
  expect(result.hits.map(({ score }) => score)).toStrictEqual(
    [1.03, 1.015, 1.01, 1.03, 1].map((factor, i) =>
      Math.fround(Math.fround(1 - i / 10) * Math.fround(factor)),
    ),
  )
})

test("A support must fit a distinct endpoint pair, windows and signatures must fit effects", () => {
  const { pattern, rank } = probes()
  const base = { ...pattern, causeRecordIds: ["b", "c"], effectRecordIds: ["a"] }
  expect(rank({ causal: signalCausal(base) }).reports[0]?.wasApplied).toBe(true)
  expect(() => rank({ causal: signalCausal({ ...base, causeRecordIds: ["b"] }) })).toThrow()
  for (const patch of [
    { explicitSupport: 5000 },
    { explicitSupport: 0, temporalSupport: 2, temporalWindows: 2 },
    { effectSignatures: 2 },
  ]) {
    const evidence = { ...base.score.evidence, ...patch }
    const row = {
      ...base,
      score: { ...base.score, evidence, assessment: assessCausalEvidence(evidence) },
    }
    expect(() => rank({ causal: signalCausal(row) })).toThrow()
  }
})

test("UP-108 and UP-110 keep refuted members out of concepts and positive hints", () => {
  for (const scar of ["b", "d"]) {
    const { rank, hint, item } = probes(scar)
    expect(() => rank({ concepts: [{ ...item, recordIds: ["b", "d"] }] })).toThrow()
    expect(() => rank({ hints: [hint] })).toThrow()
    expect(() => rank({ hints: [{ ...hint, actionKind: "Recommend" }] })).toThrow()
    const risk = rank({ hints: [{ ...hint, actionKind: "Avoid" }] })
    expect(risk.reports[0]?.coverage).toBe(Math.fround(2 / 5))
    expect(risk.hits[1]?.score).toBe(Math.fround(Math.fround(0.9) * Math.fround(0.99)))
  }
})

for (const { name, input, expected, issue } of rankProblems.refuted) {
  test(issue + " preserve the observation but withhold its boost " + name, () => {
    const { hits } = replaySignals(input.hits)
    const marked = hits.map(({ record, score }) => ({
      record: record.id === input.id ? { ...record, tags: input.tags } : record,
      score,
    }))
    const records = marked.map((h) => h.record)
    const causal = signalCausal(signalPattern("c", Math.fround(0.8), ["r1", "r2"], ["r0", "r3"]))
    const result = previewCognitiveRerank({ ...signalScope, records, causal }, marked, 5)
    expect(expected.state).toBe("Refuted")
    expect(expected.coverage).toBe(f32Hex(Math.fround(4 / 5)))
    expect(expected.hits.map(({ score }) => score)).toStrictEqual(
      hits.map(({ score }, i) =>
        f32Hex(Math.fround(score * Math.fround([0, 3].includes(i) ? 1.03 : i === 4 ? 1 : 1.01))),
      ),
    )
    expect(result.hits).toStrictEqual(marked)
    expect(result.reports[0]?.skipReason).toBe("no causal coverage")
  })
}
test("A policy hint requires a single underlying causal trigger", () => {
  const { hint, rank } = probes()
  expect(() => rank({ hints: [{ ...hint, triggerCausalIds: ["A", "B"] }] })).toThrow()
})
