import { expect, test } from "vite-plus/test"
import { assessCausalEvidence, countOutcomeSignals, type CausalEvidence } from "../src/index.ts"

const pair: CausalEvidence = {
  explicitSupport: 2,
  temporalSupport: 0,
  temporalWindows: 0,
  competingSupport: 0,
  competingOutcomes: 0,
  effectSignatures: 1,
  normalizedLift: 0.6,
  strength: 0.9,
  signals: { positive: 2, negative: 0 },
}

test("one asserted link never becomes proof, even if unrelated records inflate lift", () => {
  const signals = countOutcomeSignals([
    { tags: ["consequence-support", "consequence-support"], semanticType: "fact" },
  ])
  for (const mode of [
    "StrictRepeatedWindows",
    "TemporalClusterRecovery",
    "ExplicitTrusted",
  ] as const) {
    for (const normalizedLift of [0, 0.4, 1]) {
      const result = assessCausalEvidence(
        { ...pair, explicitSupport: 1, strength: 1, normalizedLift, signals },
        mode,
      )
      expect(result.supportMet).toBe(false)
      expect(result.state).toBe("Rejected")
      expect(result.kind).toBe(null)
    }
    const none = assessCausalEvidence(
      {
        ...pair,
        explicitSupport: 0,
        effectSignatures: 0,
        normalizedLift: 0,
        strength: 0,
        signals: { positive: 0, negative: 0 },
      },
      mode,
    )
    expect(none.state).toBe("Rejected")
    expect(none.kind).toBe(null)
  }
})

test("a high score and tied signals cannot establish a beneficial cause", () => {
  for (const n of [0, 1, 2]) {
    const result = assessCausalEvidence({ ...pair, signals: { positive: n, negative: n } })
    expect(result.state).toBe("Stable")
    expect(result.kind).toBe(null)
  }
  expect(assessCausalEvidence(pair).kind).toBe("causes")
  expect(assessCausalEvidence({ ...pair, normalizedLift: 0.2 }).kind).toBe("enables")
  expect(
    assessCausalEvidence({ ...pair, normalizedLift: 0, signals: { positive: 1, negative: 2 } })
      .kind,
  ).toBe("refutes")
  expect(assessCausalEvidence({ ...pair, strength: 0.49 }).kind).toBe(null)
})

test("a single 24-hour bucket does not qualify by default", () => {
  const burst = { ...pair, explicitSupport: 0, temporalSupport: 2, temporalWindows: 1 }
  expect(assessCausalEvidence(burst)).toStrictEqual(
    assessCausalEvidence(burst, "StrictRepeatedWindows"),
  )
  expect(assessCausalEvidence(burst).state).toBe("Rejected")
  expect(assessCausalEvidence({ ...burst, temporalWindows: 2 }).state).toBe("Stable")
  expect(assessCausalEvidence(burst, "TemporalClusterRecovery").state).toBe("Stable")
  for (const invalid of [
    { effectSignatures: 2 },
    { signals: { positive: 0, negative: 0 } },
    { signals: { positive: 1, negative: 1 } },
    { competingSupport: 1, competingOutcomes: 1 },
    { explicitSupport: 1 },
  ]) {
    expect(assessCausalEvidence({ ...burst, ...invalid }, "TemporalClusterRecovery").state).toBe(
      "Rejected",
    )
  }
})

test("competition vetoes trusted evidence before polarity or lift can decide", () => {
  const even = {
    ...pair,
    competingSupport: 2,
    competingOutcomes: 1,
    signals: { positive: 0, negative: 3 },
  }
  expect(assessCausalEvidence(even, "ExplicitTrusted").kind).toBe("refutes")
  const more = assessCausalEvidence({ ...even, competingSupport: 3 }, "ExplicitTrusted")
  expect(more.competitionMet).toBe(false)
  expect(more.state).toBe("Rejected")
  expect(more.kind).toBe("precedes")
  expect(assessCausalEvidence(even).kind).toBe(null)
  expect(
    assessCausalEvidence({ ...even, signals: { positive: 1, negative: 3 } }, "ExplicitTrusted")
      .competitionMet,
  ).toBe(false)
})

test("explicit dominance is strict and mixed outcomes block promotion across signatures", () => {
  const borderline = { ...pair, explicitSupport: 7, competingSupport: 3, competingOutcomes: 1 }
  const dominant = { ...borderline, explicitSupport: 8 }
  expect(assessCausalEvidence(borderline).state).toBe("Rejected")
  expect(assessCausalEvidence(dominant).kind).toBe("causes")
  expect(assessCausalEvidence({ ...pair, effectSignatures: 2 }).state).toBe("Rejected")
  expect(
    assessCausalEvidence({
      ...dominant,
      effectSignatures: 2,
      signals: { positive: 3, negative: 2 },
    }).state,
  ).toBe("Rejected")
})

test("untrusted summaries cannot manufacture inconsistent support or exceed the edge budget", () => {
  expect(
    assessCausalEvidence({
      ...pair,
      explicitSupport: 4999,
      competingSupport: 1,
      competingOutcomes: 1,
    }).support,
  ).toBe(4999)
  for (const fields of [
    { explicitSupport: 5001 },
    { explicitSupport: 5000, competingSupport: 1, competingOutcomes: 1 },
    { explicitSupport: -1 },
    { temporalSupport: 1 },
    { temporalWindows: 1 },
    { temporalWindows: 2, temporalSupport: 1 },
    { competingOutcomes: 1 },
    { competingSupport: 1 },
    { competingOutcomes: 3, competingSupport: 2 },
    { effectSignatures: 0 },
    { effectSignatures: 3 },
    { effectSignatures: 1.5 },
    { explicitSupport: 0, effectSignatures: 0 },
    { signals: { positive: 1, negative: Number.MAX_SAFE_INTEGER + 1 } },
    { signals: { positive: -1, negative: 0 } },
    { normalizedLift: 2.5 },
    { normalizedLift: Number.NaN },
    { normalizedLift: -1 },
    { strength: 1.01 },
    { strength: Number.POSITIVE_INFINITY },
    { strength: -Number.MIN_VALUE },
  ])
    expect(() => assessCausalEvidence({ ...pair, ...fields })).toThrow()
  for (const bad of [
    { ...pair, mode: "ExplicitTrusted" },
    { ...pair, signals: { ...pair.signals, extra: 1 } },
    null,
    {},
  ])
    expect(() => Reflect.apply(assessCausalEvidence, null, [bad])).toThrow()
  expect(() => Reflect.apply(assessCausalEvidence, null, [pair, "trusted"])).toThrow()
})

test("normalization and state thresholds use f32 precision", () => {
  for (const strength of [0.5 - 2 ** -27, 0.5, 0.75 - 2 ** -25 * 2]) {
    expect(assessCausalEvidence({ ...pair, strength }).state).toBe("Candidate")
  }
  expect(assessCausalEvidence({ ...pair, strength: 0.75 - 2 ** -27 }).state).toBe("Stable")
  expect(assessCausalEvidence({ ...pair, normalizedLift: 0.2 + 2 ** -32 }).kind).toBe("enables")
  expect(assessCausalEvidence({ ...pair, normalizedLift: Math.fround(0.2) + 2 ** -26 }).kind).toBe(
    "causes",
  )
})

test("unsigned zero has a positive sign in support and both f32 ratios", () => {
  expect(assessCausalEvidence({ ...pair, competingSupport: -0 }).competitionRatio).toBe(0)
  expect(
    assessCausalEvidence({
      ...pair,
      explicitSupport: -0,
      temporalSupport: 2,
      temporalWindows: 2,
      competingSupport: 1,
      competingOutcomes: 1,
    }).explicitDominance,
  ).toBe(0)
  const none = assessCausalEvidence({
    ...pair,
    explicitSupport: -0,
    temporalSupport: -0,
    temporalWindows: -0,
    competingSupport: -0,
    competingOutcomes: -0,
    effectSignatures: -0,
    normalizedLift: 0,
    strength: 0,
    signals: { positive: -0, negative: -0 },
  })
  expect(none.support).toBe(0)
  expect(none.competitionRatio).toBe(0)
  expect(none.explicitDominance).toBe(1)
})

test("competing evidence alone never grants even the weak ordering label", () => {
  const single = { ...pair, explicitSupport: 1, competingSupport: 2, competingOutcomes: 1 }
  const cluster = {
    ...single,
    explicitSupport: 0,
    temporalSupport: 2,
    temporalWindows: 1,
    competingSupport: 3,
  }
  for (const mode of [
    "StrictRepeatedWindows",
    "TemporalClusterRecovery",
    "ExplicitTrusted",
  ] as const) {
    expect(assessCausalEvidence(single, mode).kind).toBe(null)
    expect(assessCausalEvidence(cluster, mode).kind).toBe(null)
  }
})
