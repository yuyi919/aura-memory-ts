import { expect, test } from "vite-plus/test"
import oracle from "../../../fixtures/golden/phase-4/causal-evidence.json" with { type: "json" }
import { assessCausalEvidence, type CausalEvidenceMode } from "../src/index.ts"
import { classifyCausalSignals } from "../src/causal-evidence.ts"
import { f32Hex, readF32 } from "./float-fixture.ts"

function modeOf(mode: string): CausalEvidenceMode {
  if (
    mode === "StrictRepeatedWindows" ||
    mode === "TemporalClusterRecovery" ||
    mode === "ExplicitTrusted"
  )
    return mode
  throw new Error("Unknown fixture mode")
}

function project({
  normalizedLiftHex,
  strengthHex,
  ...fields
}: (typeof oracle.cases)[number]["input"]) {
  return { ...fields, normalizedLift: readF32(normalizedLiftHex), strength: readF32(strengthHex) }
}

for (const sample of oracle.cases) {
  test("Rust causal evidence " + sample.name, () => {
    const row = project(sample.input)
    const { competitionRatio, explicitDominance, kind, ...decision } = assessCausalEvidence(
      row,
      modeOf(sample.mode),
    )
    const raw = classifyCausalSignals(row, competitionRatio)
    expect({
      ...decision,
      competitionRatioHex: f32Hex(competitionRatio),
      explicitDominanceHex: f32Hex(explicitDominance),
      kind: raw,
    }).toStrictEqual(sample.expected)

    if (!sample.expected.supportMet || !sample.expected.repeated) expect(kind).toBe(null)
    else if (raw === "precedes") expect(kind).toBe("precedes")
    else if (sample.expected.state === "Rejected") expect(kind).toBe(null)
    else if (raw === "causes" && row.signals.positive === row.signals.negative)
      expect(kind).toBe(null)
    else expect(kind).toBe(raw)
  })
}

for (const sample of oracle.observations) {
  test("Rust " + sample.issue + " " + sample.name, () => {
    const row = project(sample.input)
    if (sample.name === "zero-support") {
      expect(sample.issue).toBe("UP-040")
      expect(sample.expected.support).toBe(0)
      expect(sample.expected.state).toBe("Rejected")
      expect(sample.expected.kind).toBe("causes")
      expect(classifyCausalSignals(row, readF32(sample.expected.competitionRatioHex))).toBe(
        "causes",
      )
      expect(() => assessCausalEvidence(row, modeOf(sample.mode))).toThrow()
      return
    }
    const result = assessCausalEvidence(row, modeOf(sample.mode))
    expect(classifyCausalSignals(row, result.competitionRatio)).toBe(sample.expected.kind)
    switch (sample.issue) {
      case "UP-039":
        expect(row.normalizedLift).toBe(0.5)
        expect(sample.expected.kind).toBe("causes")
        expect(sample.expected.unscaledSignals).toBe("enables")
        expect(sample.expected.scaledSignals).toBe("causes")
        break
      case "UP-040":
        expect(sample.expected.support).toBe(1)
        expect(sample.expected.state).toBe(
          sample.mode === "ExplicitTrusted"
            ? sample.recordCount === 2
              ? "Candidate"
              : "Stable"
            : "Rejected",
        )
        expect(result.state).toBe("Rejected")
        expect(result.supportMet).toBe(false)
        expect(result.kind).toBe(null)
        break
      case "UP-041":
        expect(row.signals.positive).toBe(sample.mixed ? 1 : 0)
        expect(row.signals.negative).toBe(row.signals.positive)
        expect(sample.expected.state).toBe("Stable")
        expect(sample.expected.kind).toBe("causes")
        expect(result.state).toBe("Stable")
        expect(result.kind).toBe(null)
        break
      default:
        throw new Error("Unreviewed causal observation")
    }
  })
}
