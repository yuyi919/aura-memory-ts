import { expect, test } from "vite-plus/test"
import policyOracle from "../../../fixtures/golden/phase-4/policy-evidence.json" with { type: "json" }
import { assessPolicyEvidence, type PolicyEvidence } from "../src/index.ts"
import { readF32, f32Hex } from "./float-fixture.ts"

for (const { name, input, expected } of policyOracle.cases) {
  test("Rust policy evidence " + name, () => {
    const {
      mode,
      explicitSupport,
      temporalSupport,
      temporalWindows,
      competingSupport,
      competingOutcomes,
      effectSignatures,
      positive,
      negative,
      strengthHex,
      temporalHex,
      stabilityHex,
      causeHex,
      effectHex,
      recordHex,
      floor,
    } = input
    if (
      mode !== "StrictRepeatedWindows" &&
      mode !== "ExplicitTrusted" &&
      mode !== "TemporalClusterRecovery"
    )
      throw new Error("Invalid policy mode")
    const basis: PolicyEvidence = {
      causal: {
        explicitSupport,
        temporalSupport,
        temporalWindows,
        competingSupport,
        competingOutcomes,
        effectSignatures,
        signals: { positive, negative },
        normalizedLift: 0.5,
        strength: readF32(strengthHex),
      },
      temporalConsistency: readF32(temporalHex),
      outcomeStability: readF32(stabilityHex),
      causeConfidence: causeHex === null ? null : readF32(causeHex),
      effectConfidence: effectHex === null ? null : readF32(effectHex),
      recordConfidence: readF32(recordHex),
      evidenceSourceFloor: floor,
    }
    const result = assessPolicyEvidence(basis, mode)
    expect(
      result && {
        actionKind: result.actionKind,
        confidenceHex: f32Hex(result.confidence),
        utilityHex: f32Hex(result.utilityScore),
        riskHex: f32Hex(result.riskScore),
        policyHex: f32Hex(result.policyStrength),
        state: result.state,
      },
    ).toStrictEqual(expected)
  })
}
