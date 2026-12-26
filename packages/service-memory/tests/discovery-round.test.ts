import { expect, test } from "vite-plus/test"
import roundSamples from "../../../fixtures/golden/phase-4/discovery-round.json" with { type: "json" }
import { DiscoveryRound, type LayerDelta } from "../src/index.ts"
import { debt, discoveryInput } from "./discovery-input.ts"
import { f32Hex } from "./float-fixture.ts"

function layerBits(delta: LayerDelta) {
  return { ...delta, churn: f32Hex(delta.churn) }
}

function summarizeRound(round: DiscoveryRound) {
  const {
    belief: { report },
    concept: {
      discovery: { candidates, ...seeds },
    },
    causal,
    policy,
    feedback,
    stability,
  } = round
  const { explicitCount, temporalCount } = causal.extraction
  const {
    beliefsTouched,
    beliefsBoosted,
    beliefsDampened,
    entries,
    netConfidenceDelta,
    netVolatilityDelta,
  } = feedback
  return {
    belief: { ...report, churnRate: f32Hex(report.churnRate) },
    concept: {
      ...seeds,
      candidates: candidates.length,
      stable: candidates.filter((c) => c.state === "stable").length,
      rejected: candidates.filter((c) => c.state === "rejected").length,
    },
    causal: {
      explicitEdges: explicitCount,
      temporalEdges: temporalCount,
      patterns: causal.patterns.length,
      stable: causal.stable,
      rejected: causal.rejected,
      averageStrength: f32Hex(causal.averageStrength),
    },
    policy: {
      hints: policy.hints.length,
      stable: policy.stable,
      suppressed: policy.suppressed,
      rejected: policy.rejected,
      averageStrength: f32Hex(policy.averageStrength),
    },
    feedback: {
      beliefsTouched,
      beliefsBoosted,
      beliefsDampened,
      entries: entries.length,
      netConfidenceDelta: f32Hex(netConfidenceDelta),
      netVolatilityDelta: f32Hex(netVolatilityDelta),
    },
    stability: {
      belief: layerBits(stability.belief),
      concept: layerBits(stability.concept),
      causal: layerBits(stability.causal),
      policy: layerBits(stability.policy),
    },
  }
}

for (const { name, input, expected } of roundSamples.cases) {
  test("Rust discovery reports, feedback and layer changes " + name, () => {
    let previous: DiscoveryRound | undefined
    const steps = input.steps.map(({ records }) => {
      const round: DiscoveryRound = new DiscoveryRound(
        discoveryInput(records.toReversed()),
        debt,
        previous,
      )
      previous = round
      return summarizeRound(round)
    })
    expect({ steps }).toStrictEqual(expected)
  })
}
