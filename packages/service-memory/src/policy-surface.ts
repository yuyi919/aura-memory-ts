import type { PolicyHint, SurfacedPolicyHint } from "./generated/memory.ts"
import { sourceTypeRank } from "./guard.ts"
import { compareUtf8 } from "./lexical.ts"
import { policyActions, policyTextLimit } from "./policy-hints.ts"
import { truncateScalars } from "./semantic-words.ts"

// @aura-source src/policy.rs:L887-L897
export const policyLimit = 10
const perDomain = 3
const minStrength = Math.fround(0.7)
const minConfidence = Math.fround(0.55)

type Eligible = PolicyHint & { readonly state: "Stable" | "Candidate" }

// @aura-source src/policy.rs:L960-L992
function eligible(h: PolicyHint, namespace: string): h is Eligible {
  return (
    h.namespace === namespace &&
    h.triggerCausalIds.length > 0 &&
    h.supportingRecordIds.length > 0 &&
    h.domain.length > 0 &&
    h.recommendation.length > 0 &&
    (h.state === "Stable" ||
      (h.state === "Candidate" && h.policyStrength >= minStrength && h.confidence >= minConfidence))
  )
}

// @aura-source src/policy.rs:L994-L1016
function compare(a: Eligible, b: Eligible) {
  return (
    b.policyStrength - a.policyStrength ||
    b.confidence - a.confidence ||
    b.riskScore - a.riskScore ||
    Number(b.state === "Stable") - Number(a.state === "Stable") ||
    compareUtf8(a.key, b.key)
  )
}

// @aura-source src/policy.rs:L137-L139
// @aura-source src/policy.rs:L903-L940
// @aura-source src/policy.rs:L1048-L1072
function visible(h: Eligible, recommendation: string): SurfacedPolicyHint {
  const {
    id,
    namespace,
    domain,
    triggerCausalIds,
    triggerConceptIds,
    triggerBeliefIds,
    supportingRecordIds,
    policyStrength,
    confidence,
    riskScore,
    evidenceSourceFloor,
  } = h
  return {
    id,
    namespace,
    domain,
    state: h.state === "Stable" ? "stable" : "candidate",
    actionKind: policyActions[h.actionKind],
    recommendation,
    policyStrength,
    confidence,
    riskScore,
    triggerCausalIds,
    triggerConceptIds,
    triggerBeliefIds,
    supportingRecordIds,
    evidenceSourceFloor,
    untrustedEvidence: sourceTypeRank(evidenceSourceFloor) < sourceTypeRank("recorded"),
  }
}

// @aura-source src/policy.rs:L953-L958
// @aura-source src/policy.rs:L1018-L1046
// @aura-issue UP-061 (docs/references/upstream-issues.md#up-061)
export function selectPolicyHints(
  hints: readonly PolicyHint[],
  namespace: string,
  limit: number = policyLimit,
): readonly SurfacedPolicyHint[] {
  const maximum = Math.min(policyLimit, limit)
  if (maximum === 0) return []
  const results: SurfacedPolicyHint[] = []
  const domains = new Map<string, number>()
  const keys = new Set<string>(),
    texts = new Set<string>()
  const rows = hints.filter((h): h is Eligible => eligible(h, namespace)).sort(compare)
  for (const hint of rows) {
    // @aura-issue UP-063 (docs/references/upstream-issues.md#up-063)
    const n = domains.get(hint.domain) ?? 0
    if (n >= perDomain || keys.has(hint.key)) continue
    const text = truncateScalars(hint.recommendation, policyTextLimit)
    if (texts.has(text)) continue
    keys.add(hint.key)
    texts.add(text)
    domains.set(hint.domain, n + 1)
    results.push(visible(hint, text))
    if (results.length === maximum) break
  }
  return results
}
