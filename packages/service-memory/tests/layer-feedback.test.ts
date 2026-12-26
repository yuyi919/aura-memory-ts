import { expect, test } from "vite-plus/test"
import layers from "../../../fixtures/golden/phase-4/layer-feedback.json" with { type: "json" }
import { applyLayerFeedback, type FeedbackPattern } from "../src/layer-feedback.ts"
import { f32Hex, readF32 } from "./float-fixture.ts"

type LayerCase = (typeof layers.cases)[number]["input"]
function readHints({ hints }: LayerCase): Parameters<typeof applyLayerFeedback>[1] {
  return hints.map(({ actionKind, state, policyStrength, id, triggerBeliefIds }) => {
    if (
      actionKind !== "Prefer" &&
      actionKind !== "Recommend" &&
      actionKind !== "Warn" &&
      actionKind !== "Avoid" &&
      actionKind !== "VerifyFirst"
    )
      throw new Error("Unknown fixture action")
    if (
      state !== "Suppressed" &&
      state !== "Rejected" &&
      state !== "Stable" &&
      state !== "Candidate"
    )
      throw new Error("Unknown hint state")
    return { id, triggerBeliefIds, state, actionKind, policyStrength: readF32(policyStrength) }
  })
}
function readPatterns({ patterns }: LayerCase): FeedbackPattern[] {
  return patterns.map(({ strength, state, ...rest }) => {
    if (
      state !== "Invalidated" &&
      state !== "Rejected" &&
      state !== "Stable" &&
      state !== "Candidate"
    )
      throw new Error("Unknown pattern state")
    return { ...rest, state, strength: readF32(strength) }
  })
}
function replay(input: LayerCase) {
  const beliefs = input.beliefs.map(({ beliefId, confidence, volatility, score, stability }) => ({
    beliefId,
    confidence: readF32(confidence),
    volatility: readF32(volatility),
    score: readF32(score),
    stability: readF32(stability),
  }))
  return applyLayerFeedback(beliefs, readHints(input), readPatterns(input))
}
function bits(row: object) {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]: [string, unknown]) => [
      key,
      typeof value === "number" ? f32Hex(value) : value,
    ]),
  )
}

for (const { name, input, expected } of layers.cases) {
  test("Rust bounded belief feedback " + name, () => {
    const { beliefs, entries, netConfidenceDelta, netVolatilityDelta, ...counters } = replay(input)
    expect({
      beliefs: beliefs.map(bits),
      entries: entries.map(bits),
      netConfidenceDelta: f32Hex(netConfidenceDelta),
      netVolatilityDelta: f32Hex(netVolatilityDelta),
      ...counters,
    }).toStrictEqual(expected)
  })
}

for (const { name, issue, input, expected } of layers.observations) {
  test(issue + " original feedback " + name, () => {
    const result = replay(input)
    const entry = expected.entries[0],
      after = result.beliefs[0]
    if (!entry || !after) throw new Error("Missing belief")
    if (issue === "UP-101") {
      expect(expected.netConfidenceDelta).toBe("00000000")
      expect(expected.beliefsDampened).toBe(1)
      expect(result.beliefsBoosted).toBe(0)
      expect(result.beliefsDampened).toBe(0)
      expect(result.beliefsTouched).toBe(1)
      expect(result.beliefs.map(bits)).toStrictEqual(expected.beliefs)
      expect(result.entries.map(bits)).toStrictEqual(expected.entries)
      return
    }
    expect(issue).toBe("UP-100")
    expect(entry.confidenceAfter).toBe("3d4ccccd")
    expect(expected.beliefsBoosted).toBe(1)
    const positive = name === "floor-exceeds-boost"
    const confidence = positive ? "3c75c290" : entry.confidenceBefore
    expect(f32Hex(after.confidence)).toBe(confidence)
    expect(f32Hex(after.score)).toBe(confidence)
    expect(result.beliefsBoosted).toBe(Number(positive))
    expect(result.beliefsDampened).toBe(0)
    expect(result.beliefsTouched).toBe(Number(name !== "floor-without-pressure"))
    expect(f32Hex(result.netConfidenceDelta)).toBe(positive ? "3ba3d70c" : "00000000")
    expect(f32Hex(after.volatility)).toBe(entry.volatilityAfter)
  })
}
