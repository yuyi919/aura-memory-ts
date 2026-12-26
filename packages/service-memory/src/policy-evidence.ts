import { Schema } from "effect"
import { captureFields } from "./belief-input.ts"
import { assessCausalEvidence } from "./causal-evidence.ts"
import {
  PolicyEvidence,
  type CausalEvidenceMode,
  type OutcomeSignals,
  type PolicyActionKind,
  type PolicyAssessment,
  type PolicyPolarity,
} from "./generated/memory.ts"
import { sourceTypeRank } from "./guard.ts"
import { textOf } from "./semantic-words.ts"

const f32 = Math.fround
const decode = Schema.decodeUnknownSync(PolicyEvidence, { onExcessProperty: "error" })

// @aura-source src/policy.rs:L160-L167
// @aura-source src/policy.rs:L442-L485
function polarityOf({ positive, negative }: OutcomeSignals): PolicyPolarity {
  if (negative > positive && negative >= 2) return "Negative"
  if (positive > negative && positive >= 2) return "Positive"
  return "Neutral"
}

// @aura-source src/policy.rs:L47-L79
// @aura-source src/policy.rs:L137-L139
// @aura-source src/policy.rs:L489-L497
// @aura-source src/policy.rs:L546-L560
function actionFor(polarity: PolicyPolarity, strength: number, floor: string): PolicyActionKind {
  if (sourceTypeRank(floor) < sourceTypeRank("recorded")) return "VerifyFirst"
  if (polarity === "Positive") return strength >= 0.75 ? "Prefer" : "Recommend"
  if (polarity === "Negative") return strength >= 0.75 ? "Avoid" : "VerifyFirst"
  return "Warn"
}

// @aura-source src/policy.rs:L573-L590
// @aura-source src/policy.rs:L659-L682
// @aura-issue UP-056 (docs/references/upstream-issues.md#up-056)
function confidenceOf({ causeConfidence, effectConfidence, recordConfidence }: PolicyEvidence) {
  let sum = 0,
    count = 0
  for (const value of [causeConfidence, effectConfidence]) {
    if (value === null) continue
    sum = f32(sum + f32(value))
    count++
  }
  return count ? f32(sum / count) : f32(recordConfidence)
}

// @aura-source src/policy.rs:L28-L41
// @aura-source src/policy.rs:L402-L414
// @aura-source src/policy.rs:L592-L608
function score(row: PolicyEvidence): PolicyAssessment {
  const strength = f32(row.causal.strength)
  const polarity = polarityOf(row.causal.signals)
  const actionKind = actionFor(polarity, strength, row.evidenceSourceFloor)
  const confidence = confidenceOf(row)
  const stability = f32(row.temporalConsistency)
  const utilityScore = f32(stability * f32(row.outcomeStability))
  const riskScore =
    polarity === "Positive" ? 0 : f32(strength * f32(polarity === "Negative" ? 0.8 : 0.3))
  let total = f32(f32(0.35) * strength)
  total = f32(total + f32(f32(0.25) * confidence))
  total = f32(total + f32(f32(0.2) * utilityScore))
  const policyStrength = f32(total + f32(f32(0.2) * stability))
  const state = policyStrength >= 0.75 ? "Stable" : policyStrength >= 0.5 ? "Candidate" : "Rejected"
  return { actionKind, polarity, confidence, utilityScore, riskScore, policyStrength, state }
}

// @aura-source src/causal.rs:L1329-L1339
// @aura-source src/policy.rs:L286-L347
// @aura-source src/policy.rs:L458-L471
// @aura-issue UP-055 (docs/references/upstream-issues.md#up-055)
export function assessPolicyEvidence(
  input: PolicyEvidence,
  mode: CausalEvidenceMode = "StrictRepeatedWindows",
): PolicyAssessment | null {
  const copy = captureFields(input)
  const causal = captureFields(copy.causal)
  causal.signals = captureFields(causal.signals)
  copy.causal = causal
  const row = decode(copy)
  textOf(row.evidenceSourceFloor)
  const gate = assessCausalEvidence(row.causal, mode)
  if (gate.state === "Rejected" || gate.support < 2 || f32(row.causal.strength) < f32(0.65))
    return null
  if (
    row.causeConfidence === null &&
    !(mode === "ExplicitTrusted" && row.causal.explicitSupport > 0)
  )
    return null
  return score(row)
}
