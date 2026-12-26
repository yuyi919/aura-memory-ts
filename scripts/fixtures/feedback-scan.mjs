import assert from "node:assert/strict"
import { createInterface } from "node:readline"
import { applyLayerFeedback } from "../../packages/service-memory/src/layer-feedback.ts"
import { f32Hex, readF32 } from "../../packages/service-memory/tests/float-fixture.ts"

function bits(row) {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key,
      typeof value === "number" ? f32Hex(value) : value,
    ]),
  )
}

let count = 0,
  entries = 0
for await (const line of createInterface({ input: process.stdin })) {
  const { input, expected, name } = JSON.parse(line)
  assert.equal(name, String(count++))
  const targets = input.beliefs.map(({ beliefId, confidence, volatility, score, stability }) => ({
    beliefId,
    confidence: readF32(confidence),
    score: readF32(score),
    volatility: readF32(volatility),
    stability: readF32(stability),
  }))
  const result = applyLayerFeedback(
    targets,
    input.hints.map((h) => ({ ...h, policyStrength: readF32(h.policyStrength) })),
    input.patterns.map((p) => ({ ...p, strength: readF32(p.strength) })),
  )
  assert.deepStrictEqual(
    {
      ...result,
      beliefs: result.beliefs.map(bits),
      netConfidenceDelta: f32Hex(result.netConfidenceDelta),
      netVolatilityDelta: f32Hex(result.netVolatilityDelta),
      entries: result.entries.map(bits),
    },
    expected,
  )
  entries += result.entries.length
}
assert.equal(count, 4096)
console.log({ count, entries })
