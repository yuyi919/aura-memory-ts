import { Schema } from "effect"
import { FeedbackVolatility, type CausalPattern, type FeedbackBelief } from "./generated/memory.ts"
import type { FeedbackPattern } from "./layer-feedback.ts"
import { dataFields, dataList } from "./list-input.ts"
import { originConfidence, type PolicySnapshot } from "./policy-input.ts"

const decode = Schema.decodeUnknownSync(FeedbackVolatility, { onExcessProperty: "error" })

// @aura-source src/belief.rs:L355-L365
// @aura-source src/belief.rs:L456-L524
export function feedbackTargets(
  { namespace, beliefs, origins }: PolicySnapshot,
  previous: readonly FeedbackVolatility[],
): FeedbackBelief[] {
  const priors = new Map<string, number>()
  for (const value of dataList(previous)) {
    const row = decode(dataFields(value))
    if (row.namespace !== namespace || priors.has(row.beliefId))
      throw new TypeError("Mismatched or duplicate belief volatility")
    priors.set(row.beliefId, Math.fround(row.volatility))
  }
  if (priors.size !== beliefs.length) throw new TypeError("Incomplete feedback scope")
  return beliefs.map(({ beliefId, confidence, score, stability, winnerId, hypotheses }) => {
    const volatility = priors.get(beliefId)
    const first = hypotheses.find((h) => h.score === score)
    if (
      volatility === undefined ||
      !Number.isSafeInteger(stability) ||
      stability < 0 ||
      stability > 16777216 ||
      (stability === 0) !== (winnerId === null) ||
      confidence !== Math.fround(confidence) ||
      confidence < 0 ||
      confidence > 1 ||
      (confidence === 0 && score !== 0) ||
      confidence !== (first?.confidence ?? 0) ||
      (winnerId === null &&
        first &&
        confidence !== originConfidence(first.prototypeRecordIds, origins))
    )
      throw new TypeError("Invalid feedback target")
    return { beliefId, confidence, volatility, score, stability }
  })
}

// @aura-source src/causal.rs:L1097-L1125
// @aura-source src/belief.rs:L1918-L1959
export function feedbackPattern(p: CausalPattern): FeedbackPattern {
  const {
    id,
    causeBeliefId,
    effectBeliefId,
    score: { assessment, evidence },
  } = p
  return {
    id,
    causeBeliefId,
    effectBeliefId,
    state: assessment.state,
    strength: evidence.strength,
    support: assessment.support,
    counterevidence: evidence.competingSupport,
  }
}
