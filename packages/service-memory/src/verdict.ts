import { Schema } from "effect"
import { captureFields } from "./belief-input.ts"
import {
  LinkedConsequence,
  RefutationCorrection,
  ScopedVerdict,
  type ConsequencePolarity,
  type ConsequencePreview,
  type VerdictPreview,
  type WorldVerdict,
} from "./generated/memory.ts"
import { hasText } from "./model.ts"

const parseCurrent = Schema.decodeUnknownSync(ScopedVerdict, { onExcessProperty: "error" })
const parseEvidence = Schema.decodeUnknownSync(LinkedConsequence, { onExcessProperty: "error" })
const parseCorrection = Schema.decodeUnknownSync(RefutationCorrection, {
  onExcessProperty: "error",
})

// @aura-source src/aura.rs:L2185-L2236
// @aura-issue UP-024 (docs/references/upstream-issues.md#up-024)
function scoped(current: ScopedVerdict, event: LinkedConsequence | RefutationCorrection) {
  const state = parseCurrent(captureFields(current))
  const { namespace, beliefId } = state
  if (
    !hasText(namespace) ||
    !hasText(beliefId) ||
    namespace.includes("\0") ||
    beliefId.includes("\0")
  )
    throw new TypeError("Invalid belief target")
  return { state, fields: captureFields(event, { target: state }) }
}

const supports = new Set(["support", "supports", "supported", "success", "pass", "passed", "ok"])
const refutes = new Set(["refute", "refutes", "refuted", "failure", "fail", "failed", "panic"])

// @aura-source src/consequence.rs:L37-L82
// @aura-issue UP-025 (docs/references/upstream-issues.md#up-025)
function classify({ consequence, trust }: LinkedConsequence): ConsequencePolarity {
  if (!hasText(consequence)) throw new TypeError("Expected a nonblank consequence")
  const word =
    /^\p{White_Space}*([A-Za-z]+)\p{White_Space}*$/u.exec(consequence)?.[1]?.toLowerCase() ?? ""
  const positive = supports.has(word)
  const negative = refutes.has(word)
  if ((positive && trust < 0) || (negative && trust > 0))
    throw new TypeError("Consequence and signed trust disagree")
  if (positive || trust > 0) return "supports"
  if (negative || trust < 0) return "refutes"
  return "inconclusive"
}

// @aura-source src/belief.rs:L191-L206
// @aura-source src/belief.rs:L446-L451
function preview(current: ScopedVerdict, worldVerdict: WorldVerdict): VerdictPreview {
  return {
    next: { ...current, worldVerdict },
    changed: current.worldVerdict !== worldVerdict,
    needsVerification: worldVerdict === "EvidenceDebt",
  }
}

// @aura-source src/aura.rs:L2224-L2229
// @aura-source src/belief.rs:L394-L429
export function previewConsequence(
  current: ScopedVerdict,
  event: LinkedConsequence,
): ConsequencePreview {
  const { state, fields } = scoped(current, event)
  const polarity = classify(parseEvidence(fields))
  let next = state.worldVerdict
  if (polarity === "refutes") next = "Refuted"
  else if (polarity === "supports" && next === "EvidenceDebt") next = "Confirmed"
  return { ...preview(state, next), polarity }
}

// @aura-source src/belief.rs:L431-L444
export function previewRefutationClear(
  current: ScopedVerdict,
  correction: RefutationCorrection,
): VerdictPreview {
  const { state, fields } = scoped(current, correction)
  if (!hasText(parseCorrection(fields).reason))
    throw new TypeError("Expected a reason to clear a refutation")
  return preview(state, state.worldVerdict === "Refuted" ? "EvidenceDebt" : state.worldVerdict)
}
