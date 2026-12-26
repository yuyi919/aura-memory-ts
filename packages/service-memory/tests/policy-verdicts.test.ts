import { expect, test } from "vite-plus/test"
import verdictSamples from "../../../fixtures/golden/phase-4/policy-verdicts.json" with { type: "json" }
import { prepareVerdict } from "./verdict-input.ts"
import { f32Hex } from "./float-fixture.ts"

for (const { input, expected, name } of verdictSamples.cases) {
  test("Rust verdict to policy and feedback " + name, () => {
    const { snapshot, history, discovery, priors, sides } = prepareVerdict({
      ...input,
      records: input.records.toReversed(),
    })
    expect(discovery.patterns).toHaveLength(1)
    const p = discovery.patterns[0]
    if (!p) throw new Error("missing causal pattern")
    const pattern = {
      state: p.score.assessment.state,
      support: p.score.assessment.support,
      strength: f32Hex(p.score.evidence.strength),
    }
    const report = history.policyHints(snapshot)
    const hints = report.hints.map(
      ({ actionKind, state, confidence, policyStrength, utilityScore, riskScore }) => ({
        actionKind,
        state,
        confidence: f32Hex(confidence),
        policyStrength: f32Hex(policyStrength),
        utilityScore: f32Hex(utilityScore),
        riskScore: f32Hex(riskScore),
      }),
    )
    const review = history.previewLayerFeedback(snapshot, priors)
    const {
      beliefsTouched,
      beliefsBoosted,
      beliefsDampened,
      netConfidenceDelta,
      netVolatilityDelta,
    } = review
    const targets = review.beliefs
      .map(({ beliefId, confidence, score, volatility }) => ({
        side: sides.get(beliefId),
        confidence: f32Hex(confidence),
        score: f32Hex(score),
        volatility: f32Hex(volatility),
      }))
      .sort((a, b) => Number(a.side === "effect") - Number(b.side === "effect"))
    const feedback = {
      beliefsTouched,
      beliefsBoosted,
      beliefsDampened,
      netConfidenceDelta: f32Hex(netConfidenceDelta),
      netVolatilityDelta: f32Hex(netVolatilityDelta),
      entries: review.entries.length,
      audit: review.entries
        .map(({ beliefId, sourceId, sourceKind, reason, ...values }) => {
          expect(sourceId).toBe(sourceKind === "policy" ? report.hints[0]?.id : p.id)
          return {
            side: sides.get(beliefId),
            sourceKind,
            reason,
            ...Object.fromEntries(Object.entries(values).map(([k, v]) => [k, f32Hex(v)])),
          }
        })
        .sort((a, b) => Number(a.side === "effect") - Number(b.side === "effect")),
      targets,
    }
    expect({ pattern, hints, feedback }).toStrictEqual(expected)
  })
}
