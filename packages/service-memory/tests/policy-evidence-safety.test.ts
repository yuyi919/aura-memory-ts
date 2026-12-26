import { expect, test } from "vite-plus/test"
import { assessPolicyEvidence, type PolicyEvidence, type CausalEvidenceMode } from "../src/index.ts"
import { readF32 } from "./float-fixture.ts"

const approved: PolicyEvidence = {
  causal: {
    explicitSupport: 2,
    temporalSupport: 0,
    temporalWindows: 0,
    competingSupport: 0,
    competingOutcomes: 0,
    effectSignatures: 1,
    normalizedLift: 0.8,
    strength: 0.9,
    signals: { positive: 2, negative: 0 },
  },
  temporalConsistency: 1,
  outcomeStability: 1,
  causeConfidence: 1,
  effectConfidence: null,
  recordConfidence: 0.5,
  evidenceSourceFloor: "recorded",
}

const modes: readonly CausalEvidenceMode[] = [
  "StrictRepeatedWindows",
  "ExplicitTrusted",
  "TemporalClusterRecovery",
]
const revise = (change: Partial<PolicyEvidence["causal"]>): PolicyEvidence => ({
  ...approved,
  causal: { ...approved.causal, ...change },
})

test("no mode turns a single assertion, an under-strength pair or a minority into advice", () => {
  for (const mode of modes) {
    expect(assessPolicyEvidence(revise({ strength: 1, explicitSupport: 1 }), mode)).toBe(null)
    expect(assessPolicyEvidence(revise({ strength: readF32("3f266665") }), mode)).toBe(null)
    expect(assessPolicyEvidence(revise({ strength: readF32("3f266666") }), mode)?.actionKind).toBe(
      "Recommend",
    )
    expect(assessPolicyEvidence(revise({ strength: readF32("3f266667") }), mode)?.actionKind).toBe(
      "Recommend",
    )
    expect(assessPolicyEvidence(revise({ competingSupport: 3, competingOutcomes: 1 }), mode)).toBe(
      null,
    )
    expect(
      assessPolicyEvidence(
        revise({ effectSignatures: 2, signals: { positive: 2, negative: 2 } }),
        mode,
      ),
    ).toBe(null)
  }
})

test("an explicit pair may replace missing cause backing only with explicit trust", () => {
  const absent = { ...approved, causeConfidence: null, effectConfidence: 0.25 }
  expect(assessPolicyEvidence(absent)).toBe(null)
  expect(assessPolicyEvidence(absent, "TemporalClusterRecovery")).toBe(null)
  expect(assessPolicyEvidence(absent, "ExplicitTrusted")?.confidence).toBe(0.25)
  const temporal = revise({ explicitSupport: 0, temporalSupport: 2, temporalWindows: 2 })
  expect(assessPolicyEvidence({ ...temporal, causeConfidence: null }, "ExplicitTrusted")).toBe(null)
  expect(assessPolicyEvidence(temporal)?.actionKind).toBe("Prefer")
})

test("known zeros count in a belief mean and only missing beliefs use the record mean", () => {
  for (const [causeConfidence, effectConfidence, expected] of [
    [0, 0, 0],
    [0, null, 0],
    [null, 0, 0],
    [0, 1, 0.5],
    [1, 0, 0.5],
    [null, null, 0.75],
  ] as const) {
    const result = assessPolicyEvidence(
      { ...approved, causeConfidence, effectConfidence, recordConfidence: 0.75 },
      "ExplicitTrusted",
    )
    expect(result?.confidence).toBe(expected)
  }
})

test("the source floor limits all action kinds independently of polarity or trust mode", () => {
  for (const [positive, negative, strength, polarity, action] of [
    [2, 0, 0.75, "Positive", "Prefer"],
    [2, 1, 0.74, "Positive", "Recommend"],
    [0, 2, 0.75, "Negative", "Avoid"],
    [1, 2, 0.74, "Negative", "VerifyFirst"],
    [1, 0, 1, "Neutral", "Warn"],
    [1, 1, 1, "Neutral", "Warn"],
    [2, 2, 1, "Neutral", "Warn"],
  ] as const) {
    const row = revise({ strength, signals: { positive, negative } })
    const ordinary = assessPolicyEvidence(row)
    expect(ordinary?.polarity).toBe(polarity)
    expect(ordinary?.actionKind).toBe(action)
    for (const evidenceSourceFloor of [
      "retrieved",
      "generated",
      "inferred",
      "RECORDED",
      "unknown",
      "recorded ",
      "",
    ]) {
      const result = assessPolicyEvidence({ ...row, evidenceSourceFloor })
      expect(result).toStrictEqual({ ...ordinary, actionKind: "VerifyFirst" })
    }
  }
  expect(
    assessPolicyEvidence({ ...approved, evidenceSourceFloor: "generated" }, "ExplicitTrusted")
      ?.actionKind,
  ).toBe("VerifyFirst")
})

test("policy rejection retains diagnostics while an unqualified seed returns nothing", () => {
  const minimum = revise({ strength: 0.65 })
  const scored = assessPolicyEvidence({
    ...minimum,
    causeConfidence: 0,
    outcomeStability: 0,
    temporalConsistency: 0.6,
  })
  expect(scored?.state).toBe("Rejected")
  expect(assessPolicyEvidence(revise({ strength: 0.64 }))).toBe(null)
})

test("the policy boundary rejects bad provenance, non-finite components and impossible support", () => {
  const inherited = Object.create(approved) as PolicyEvidence
  for (const row of [
    inherited,
    { ...approved, extra: 1 },
    { ...approved, evidenceSourceFloor: "\ud800" },
    { ...approved, causeConfidence: undefined },
    { ...approved, recordConfidence: 1.01 },
    { ...approved, effectConfidence: NaN },
    { ...approved, temporalConsistency: -1 },
    { ...approved, outcomeStability: Infinity },
    { ...approved, causal: Object.create(approved.causal) as unknown },
    revise({ temporalWindows: 1 }),
    revise({ competingSupport: 5000, competingOutcomes: 1 }),
    revise({ effectSignatures: 3 }),
    revise({ signals: { positive: -1, negative: 1 } }),
  ])
    expect(() => assessPolicyEvidence(row as PolicyEvidence)).toThrow()
  expect(() => assessPolicyEvidence(approved, "mixed" as never)).toThrow()
})
