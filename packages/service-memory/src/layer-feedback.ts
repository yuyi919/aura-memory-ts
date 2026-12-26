import { compareUtf8 } from "./lexical.ts"
import type {
  CausalAssessment,
  FeedbackBelief,
  FeedbackEntry,
  FeedbackReview,
  PolicyActionKind,
  PolicyHint,
} from "./generated/memory.ts"

type Hint = Pick<PolicyHint, "id" | "state" | "actionKind" | "policyStrength" | "triggerBeliefIds">
export type FeedbackPattern = {
  readonly id: string
  readonly causeBeliefId: string | null
  readonly effectBeliefId: string | null
  readonly state: CausalAssessment["state"] | "Invalidated"
  readonly strength: number
  readonly support: number
  readonly counterevidence: number
}
type Signal = Pick<FeedbackEntry, "sourceKind" | "sourceId" | "reason" | "deltaRequested"> & {
  readonly volatility: number
}
type Projection = Omit<FeedbackReview, "namespace" | "at">
const f32 = Math.fround
const epsilon = 2 ** -23

// @aura-source src/belief.rs:L1884-L1916
const directions: Record<PolicyActionKind, number> = {
  Avoid: -0.1,
  VerifyFirst: -0.06,
  Warn: -0.03,
  Prefer: 0.05,
  Recommend: 0.03,
}
function policySignal(h: Hint): Signal | null {
  if (h.state === "Suppressed" || h.state === "Rejected") return null
  const strength = Math.max(0, h.policyStrength)
  const deltaRequested = f32(
    f32(f32(directions[h.actionKind]) * strength) * (h.state === "Stable" ? 1 : f32(0.6)),
  )
  return {
    sourceKind: "policy",
    sourceId: h.id,
    reason: (h.state + ":" + h.actionKind).toLowerCase(),
    deltaRequested,
    volatility: f32(f32(deltaRequested < 0 ? 0.01 : -0.005) * strength),
  }
}

// @aura-source src/belief.rs:L1918-L1960
function causalSignal(p: FeedbackPattern): Signal | null {
  if (p.state === "Invalidated") return null
  const base = { sourceKind: "causal" as const, sourceId: p.id }
  if (p.state === "Rejected") {
    const total = f32(Math.max(1, p.support + p.counterevidence))
    const pressure = f32(f32(p.counterevidence) / total)
    return {
      ...base,
      reason: "rejected_pattern:counterevidence=" + p.counterevidence,
      deltaRequested: -f32(f32(0.02) + f32(f32(0.04) * pressure)),
      volatility: f32(f32(0.03) + f32(f32(0.12) * pressure)),
    }
  }
  const stable = p.state === "Stable",
    strength = Math.max(0, p.strength)
  return {
    ...base,
    reason: stable ? "stable_pattern" : "candidate_pattern",
    deltaRequested: f32(f32(stable ? 0.03 : 0.015) * strength),
    volatility: f32(f32(stable ? -0.02 : -0.01) * strength),
  }
}

function byId(a: { readonly id: string }, b: { readonly id: string }) {
  return compareUtf8(a.id, b.id)
}

// @aura-source src/belief.rs:L1882-L1969
// @aura-issue UP-102 (docs/references/upstream-issues.md#up-102)
function groupSignals(hints: readonly Hint[], patterns: readonly FeedbackPattern[]) {
  const pending = new Map<string, Signal[]>()
  function add(ids: readonly (string | null)[], signal: Signal | null) {
    if (!signal) return
    for (const id of new Set(ids)) {
      if (id === null) continue
      const list = pending.get(id) ?? []
      list.push(signal)
      pending.set(id, list)
    }
  }
  for (const h of hints.toSorted(byId)) add(h.triggerBeliefIds, policySignal(h))
  for (const p of patterns.toSorted(byId)) add([p.causeBeliefId, p.effectBeliefId], causalSignal(p))
  return pending
}

// @aura-source src/belief.rs:L1990-L1995
// @aura-issue UP-103 (docs/references/upstream-issues.md#up-103)
function adjustedScore(old: FeedbackBelief, confidence: number) {
  if (old.confidence === 0) return confidence
  const ratio = confidence / old.confidence
  const rounded = f32(ratio)
  const score = f32(old.score * (Number.isFinite(rounded) ? rounded : ratio))
  if (!Number.isFinite(score)) throw new RangeError("Non-finite feedback score")
  return score
}

// @aura-source src/belief.rs:L77-L81
// @aura-source src/belief.rs:L1964-L2003
function adjust(old: FeedbackBelief, signals: readonly Signal[]) {
  let raw = -0,
    rawVolatility = -0
  for (const e of signals) {
    raw = f32(raw + e.deltaRequested)
    rawVolatility = f32(rawVolatility + e.volatility)
  }
  const delta = Math.max(f32(-0.18), Math.min(f32(0.08), raw))
  const change = Math.max(f32(-0.06), Math.min(f32(0.2), rawVolatility))
  // @aura-issue UP-100 (docs/references/upstream-issues.md#up-100)
  const floor = Math.min(old.confidence, f32(0.05))
  const confidence = Math.max(floor, Math.min(1, f32(old.confidence + delta)))
  const volatility = Math.max(0, Math.min(1, f32(old.volatility + change)))
  const applied = f32(confidence - old.confidence),
    moved = f32(volatility - old.volatility)
  if (Math.abs(applied) < epsilon && Math.abs(moved) < epsilon) return null
  const next = { ...old, confidence, volatility, score: adjustedScore(old, confidence) }
  return { raw, rawVolatility, applied, moved, next }
}

// @aura-source src/belief.rs:L2014-L2041
// @aura-issue UP-104 (docs/references/upstream-issues.md#up-104)
function share(amount: number, requested: number, total: number) {
  return Math.abs(total) > epsilon ? f32(amount * f32(requested / total)) : 0
}

// @aura-source src/belief.rs:L1963-L2045
export function applyLayerFeedback(
  targets: readonly FeedbackBelief[],
  hints: readonly Hint[],
  patterns: readonly FeedbackPattern[],
): Projection {
  const pending = groupSignals(hints, patterns)
  const entries: FeedbackEntry[] = []
  let beliefsTouched = 0,
    beliefsBoosted = 0,
    beliefsDampened = 0,
    netConfidenceDelta = 0,
    netVolatilityDelta = 0
  const beliefs = targets
    .toSorted((a, b) => compareUtf8(a.beliefId, b.beliefId))
    .map((old) => {
      const { beliefId, stability } = old
      const signals = pending.get(beliefId)
      if (!signals) return old
      const update = adjust(old, signals)
      if (!update) return old
      const { raw, rawVolatility, applied, moved, next } = update
      beliefsTouched++
      netConfidenceDelta = f32(netConfidenceDelta + applied)
      netVolatilityDelta = f32(netVolatilityDelta + moved)
      // @aura-issue UP-101 (docs/references/upstream-issues.md#up-101)
      if (applied > 0) beliefsBoosted++
      if (applied < 0) beliefsDampened++
      for (const { sourceKind, sourceId, reason, deltaRequested, volatility } of signals) {
        entries.push({
          beliefId,
          sourceKind,
          sourceId,
          reason,
          deltaRequested,
          deltaApplied: share(applied, deltaRequested, raw),
          confidenceBefore: old.confidence,
          confidenceAfter: next.confidence,
          volatilityBefore: old.volatility,
          volatilityAfter: next.volatility,
          volatilityDeltaApplied: share(moved, volatility, rawVolatility),
          stabilityBefore: stability,
          stabilityAfter: stability,
          stabilityDeltaApplied: 0,
        })
      }
      return next
    })
  return {
    beliefs,
    beliefsTouched,
    beliefsBoosted,
    beliefsDampened,
    netConfidenceDelta,
    netVolatilityDelta,
    entries,
  }
}
