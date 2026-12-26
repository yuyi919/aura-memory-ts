import { expect, test } from "vite-plus/test"
import scoreOracle from "../../../fixtures/golden/phase-4/causal-score.json" with { type: "json" }
import { scoreCausalPattern, type CausalEvidenceMode, type CausalScore } from "../src/index.ts"
import { f32Hex, readF32 } from "./float-fixture.ts"

function modeOf(mode: string): CausalEvidenceMode {
  if (
    mode === "StrictRepeatedWindows" ||
    mode === "TemporalClusterRecovery" ||
    mode === "ExplicitTrusted"
  )
    return mode
  throw new Error("Invalid scoring mode")
}

function snapshot({ records, ...rest }: (typeof scoreOracle.cases)[number]["input"]) {
  return {
    ...rest,
    records: records.map(({ strengthHex, ...row }) => ({ ...row, strength: readF32(strengthHex) })),
  }
}

function metrics({ evidence, temporalConsistency, outcomeStability }: CausalScore) {
  return {
    normalizedLiftHex: f32Hex(evidence.normalizedLift),
    temporalConsistencyHex: f32Hex(temporalConsistency),
    outcomeStabilityHex: f32Hex(outcomeStability),
    strengthHex: f32Hex(evidence.strength),
    effectSignatures: evidence.effectSignatures,
    signals: evidence.signals,
  }
}

for (const { name, input, mode, expected } of scoreOracle.cases) {
  test("Rust causal pattern strength " + name, () => {
    const group = snapshot(input)
    const result = scoreCausalPattern(group, modeOf(mode))
    expect(metrics(result)).toStrictEqual(expected)
    expect(result.assessment.support).toBe(group.edges.length)
    expect(
      scoreCausalPattern(
        { ...group, edges: group.edges.toReversed(), records: group.records.toReversed() },
        modeOf(mode),
      ),
    ).toStrictEqual(result)
  })
}

for (const { issue, name, input, mode, expected, observedState } of scoreOracle.observations) {
  test("Rust score " + issue + " " + name, () => {
    const group = snapshot(input)
    const result = scoreCausalPattern(group, modeOf(mode))
    switch (issue) {
      case "UP-040": {
        const tied = name === "trusted-simultaneous"
        expect(observedState).toBe(tied ? "Candidate" : "Stable")
        expect(expected.strengthHex).toBe(tied ? "3f2a05c5" : "3f48be17")
        expect(expected.temporalConsistencyHex).toBe(tied ? "3f19999a" : "3f800000")
        expect(result.assessment.state).toBe("Rejected")
        expect(metrics(result)).toStrictEqual({
          ...expected,
          temporalConsistencyHex: tied ? "00000000" : "3f800000",
          strengthHex: f32Hex(Math.fround(0.3)),
        })
        break
      }
      case "UP-042": {
        const two = group.edges.length === 2
        expect(observedState).toBe("Candidate")
        expect(readF32(expected.temporalConsistencyHex)).toBe(two ? 0.75 : Math.fround(2 / 3))
        expect(metrics(result)).toStrictEqual({
          ...expected,
          temporalConsistencyHex: "3f800000",
          strengthHex: two ? "3f31b254" : "3f355338",
        })
        break
      }
      case "UP-043":
        expect(observedState).toBe("Stable")
        expect(expected.effectSignatures).toBe(1)
        expect(metrics(result)).toStrictEqual({ ...expected, effectSignatures: 2 })
        expect(result.assessment.state).toBe("Rejected")
        break
      default:
        throw new Error("Unreviewed observation")
    }
  })
}
