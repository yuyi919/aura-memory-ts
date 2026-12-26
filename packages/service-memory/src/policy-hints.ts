import type {
  CausalPattern,
  CausalRecord,
  PolicyAssessment,
  PolicyActionKind,
  PolicyHint,
  PolicyDiscovery,
} from "./generated/memory.ts"
import { sourceTypeRank } from "./guard.ts"
import { compareUtf8 } from "./lexical.ts"
import { hasText } from "./model.ts"
import { assessPolicyEvidence } from "./policy-evidence.ts"
import type { PolicySnapshot } from "./policy-input.ts"
import { tieKey } from "./tie-key.ts"

const f32 = Math.fround
// @aura-source src/policy.rs:L816-L824
// @aura-issue UP-064 (docs/references/upstream-issues.md#up-064)
export const policyActions = {
  Prefer: "prefer",
  Recommend: "recommend",
  Warn: "warn",
  Avoid: "avoid",
  VerifyFirst: "verify",
} as const satisfies Record<PolicyActionKind, string>

// @aura-source src/policy.rs:L636-L657
// @aura-issue UP-058 (docs/references/upstream-issues.md#up-058)
function domainOf(causes: readonly CausalRecord[]) {
  const counts = new Map<string, number>()
  for (const row of causes)
    for (const tag of row.tags) if (hasText(tag)) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  return [...counts]
    .sort(([a, x], [b, y]) => y - x || compareUtf8(a, b))
    .slice(0, 2)
    .map(([tag]) => tag.replaceAll("%", "%25").replaceAll("/", "%2F"))
    .join("/")
}

// @aura-source src/policy.rs:L826-L833
export function truncatePolicy(text: string, max: number) {
  let result = "",
    i = 0
  for (const ch of text) {
    if (i++ === max) return result + "..."
    result += ch
  }
  return result
}

// @aura-source src/policy.rs:L685-L725
// @aura-issue UP-057 (docs/references/upstream-issues.md#up-057)
function template({ actionKind, polarity }: PolicyAssessment, subject: string) {
  switch (actionKind) {
    case "Avoid":
      return "Avoid: " + subject + " has been associated with negative outcomes."
    case "VerifyFirst":
      return (
        "Verify first: " +
        subject +
        (polarity === "Negative"
          ? " has shown risk signals — check before proceeding."
          : " relies on unverified evidence — check the sources before proceeding.")
      )
    case "Prefer":
      return "Prefer: " + subject + " has consistently led to positive outcomes."
    case "Recommend":
      return "Recommend: " + subject + " has shown positive signals."
    case "Warn":
      return "Warning: " + subject + " has a strong causal pattern but unclear polarity."
  }
}

// @aura-source src/policy.rs:L1052-L1068
// @aura-issue UP-062 (docs/references/upstream-issues.md#up-062)
export const policyTextLimit = 200

function recommend(
  assessment: PolicyAssessment,
  domain: string,
  content: string,
  view: "audit" | "surface",
) {
  const prefix = "'" + truncatePolicy(content, 80) + "' in domain ["
  const render = (tag: string) => template(assessment, prefix + tag + "]")
  if (view === "surface") {
    const budget = policyTextLimit - Array.from(render("")).length
    if (domain.length > budget) {
      const tokens = Array.from(domain)
      if (tokens.length > budget) {
        const trailing = Math.floor((budget - 3) / 2)
        const leading = budget - 3 - trailing
        return render(tokens.slice(0, leading).join("") + "..." + tokens.slice(-trailing).join(""))
      }
    }
  }
  return render(domain)
}

// @aura-source src/policy.rs:L501-L605
// @aura-issue UP-060 (docs/references/upstream-issues.md#up-060)
function projection(snapshot: PolicySnapshot, p: CausalPattern) {
  const { origins, winners, concepts, mode } = snapshot
  const { causeBeliefId, effectBeliefId, score } = p
  const { evidence, temporalConsistency, outcomeStability } = score
  const triggerBeliefIds = [causeBeliefId, effectBeliefId].filter((id) => id !== null)
  const triggerConceptIds = [...new Set(triggerBeliefIds.flatMap((id) => concepts.get(id) ?? []))]
  const supportingRecordIds = [
    ...new Set([
      ...p.causeRecordIds,
      ...p.effectRecordIds,
      ...triggerBeliefIds.flatMap((id) => winners.get(id)?.prototypeRecordIds ?? []),
    ]),
  ].sort(compareUtf8)
  let sum = 0,
    rank = Infinity,
    evidenceSourceFloor = "generated"
  for (const id of supportingRecordIds) {
    const row = origins.get(id)
    if (!row) throw new TypeError("Missing policy origin")
    sum = f32(sum + row.confidence)
    const trust = sourceTypeRank(row.label)
    if (trust < rank) {
      evidenceSourceFloor = row.label
      rank = trust
    }
  }
  function confidence(id: string | null) {
    if (id === null) return null
    const winner = winners.get(id)
    if (!winner) throw new TypeError("Missing policy belief")
    return winner.belief.confidence
  }
  const assessment = assessPolicyEvidence(
    {
      causal: evidence,
      temporalConsistency,
      outcomeStability,
      causeConfidence: confidence(causeBeliefId),
      effectConfidence: confidence(effectBeliefId),
      recordConfidence: f32(sum / f32(supportingRecordIds.length)),
      evidenceSourceFloor,
    },
    mode,
  )
  return {
    assessment,
    triggerBeliefIds,
    triggerConceptIds,
    supportingRecordIds,
    evidenceSourceFloor,
  }
}

// @aura-source src/policy.rs:L611-L633
// @aura-source src/policy.rs:L809-L824
function makeHint(
  snapshot: PolicySnapshot,
  p: CausalPattern,
  view: "audit" | "surface",
): PolicyHint | null {
  if (p.score.assessment.state === "Rejected") return null
  const { assessment, ...refs } = projection(snapshot, p)
  if (!assessment) return null
  const { namespace, at: lastUpdated } = snapshot
  const { actionKind, confidence, utilityScore, riskScore, policyStrength, state } = assessment
  const key = namespace + ":" + policyActions[actionKind] + ":" + p.key
  const id = "p-" + tieKey(key).toString(16).padStart(12, "0")
  const causeRecordIds = p.causeRecordIds.toSorted(compareUtf8)
  const causes = causeRecordIds.map((rid) => {
    const row = snapshot.records.get(rid)
    if (!row) throw new TypeError("Missing policy cause")
    return row
  })
  const domain = domainOf(causes)
  const recommendation = recommend(assessment, domain, causes[0]?.content ?? "this action", view)
  return {
    id,
    key,
    namespace,
    actionKind,
    domain,
    recommendation,
    triggerCausalIds: [p.id],
    causeRecordIds,
    ...refs,
    confidence,
    utilityScore,
    riskScore,
    policyStrength,
    state,
    lastUpdated,
  }
}

function positive(hint: PolicyHint) {
  return hint.actionKind === "Prefer" || hint.actionKind === "Recommend"
}

// @aura-source src/policy.rs:L732-L793
// @aura-issue UP-059 (docs/references/upstream-issues.md#up-059)
function suppress(hints: PolicyHint[]) {
  type Maxima = { positive: number; other: number }
  const domains = new Map<string, Map<string, Maxima>>()
  for (const hint of hints) {
    const group = domains.get(hint.domain) ?? new Map<string, Maxima>()
    const direction = positive(hint) ? "positive" : "other"
    for (const id of hint.causeRecordIds) {
      const pair = group.get(id) ?? { positive: -1, other: -1 }
      pair[direction] = Math.max(pair[direction], hint.policyStrength)
      group.set(id, pair)
    }
    domains.set(hint.domain, group)
  }
  return hints.map((hint): PolicyHint => {
    const domain = domains.get(hint.domain)
    const loses = hint.causeRecordIds.some((id) => {
      const pair = domain?.get(id)
      if (!pair) return false
      return positive(hint)
        ? pair.other >= hint.policyStrength
        : pair.positive > hint.policyStrength
    })
    return loses ? { ...hint, state: "Suppressed" } : hint
  })
}

// @aura-source src/policy.rs:L356-L435
export function buildPolicyHints(
  snapshot: PolicySnapshot,
  patterns: readonly CausalPattern[],
  view: "audit" | "surface",
  include: (hint: PolicyHint) => boolean,
): PolicyDiscovery {
  const raw: PolicyHint[] = []
  const seen = new Set<string>()
  for (const p of patterns) {
    const hint = makeHint(snapshot, p, view)
    if (!hint) continue
    if (seen.has(hint.id)) throw new TypeError("Colliding policy identity")
    seen.add(hint.id)
    raw.push(hint)
  }
  // @aura-issue UP-065 (docs/references/upstream-issues.md#up-065)
  const hints = suppress(raw.sort((a, b) => compareUtf8(a.key, b.key))).filter(include)
  let stable = 0,
    suppressed = 0,
    rejected = 0,
    sum = 0
  for (const h of hints) {
    if (h.state === "Stable") stable++
    if (h.state === "Suppressed") suppressed++
    if (h.state === "Rejected") rejected++
    sum = f32(sum + h.policyStrength)
  }
  return {
    hints,
    stable,
    suppressed,
    rejected,
    averageStrength: hints.length ? f32(sum / hints.length) : 0,
  }
}
