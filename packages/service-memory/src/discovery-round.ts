import { BeliefRound } from "./belief-round.ts"
import { CausalHistory } from "./causal-history.ts"
import { discoverySources, readDiscovery } from "./discovery-input.ts"
import type {
  CausalDiscovery,
  DiscoveryInput,
  FeedbackReview,
  LayerStability,
  PolicyDiscovery,
  PolicyInput,
  WinnerConceptReport,
  WinnerVerdict,
} from "./generated/memory.ts"
import { layerStability } from "./layer-stability.ts"
import { ownField } from "./list-input.ts"
import { readVerdicts } from "./winner-verdicts.ts"

export function freezeProjection<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeProjection(child)
    Object.freeze(value)
  }
  return value
}

// @aura-source src/belief.rs:L456-L524
// @aura-source src/belief.rs:L1978-L1996
// @aura-issue UP-111 (docs/references/upstream-issues.md#up-111)
function pressure(current: BeliefRound, previous?: DiscoveryRound) {
  const winners = new Map(previous?.belief.beliefs.map((b) => [b.beliefId, b.winnerId]))
  const values = new Map(previous?.feedback.beliefs.map((b) => [b.beliefId, b.volatility]))
  return current.beliefs.map(({ namespace, beliefId, winnerId }) => ({
    namespace,
    beliefId,
    volatility:
      winnerId !== null && winners.get(beliefId) === winnerId ? (values.get(beliefId) ?? 0) : 0,
  }))
}

// @aura-source src/causal.rs:L533-L552
// @aura-source src/policy.rs:L254-L261
function applyCorrections(history: CausalHistory, current: DiscoveryInput, prior?: PolicyInput) {
  for (const { target, reason } of ownField(current, "retractions") ?? []) {
    if (!prior || !history.retractPolicyHint(prior, target, reason))
      throw new TypeError("Unknown or inactive previous policy")
  }
  const active = new Map(history.active().map((r) => [r.id, r.key]))
  for (const { target, reason } of ownField(current, "invalidations") ?? []) {
    if (active.get(target.id) !== target.key || !history.invalidate(target, current.at, reason))
      throw new TypeError("Unknown or inactive previous cause")
    active.delete(target.id)
  }
}

// @aura-source src/maintenance_service.rs:L314-L516
export class DiscoveryRound {
  readonly #history: CausalHistory
  readonly #snapshot: PolicyInput
  readonly belief: BeliefRound
  readonly concept: WinnerConceptReport
  readonly causal: CausalDiscovery
  readonly policy: PolicyDiscovery
  readonly feedback: FeedbackReview
  readonly stability: LayerStability

  constructor(
    input: DiscoveryInput,
    decide: (current: BeliefRound) => readonly WinnerVerdict[],
    previous?: DiscoveryRound,
  ) {
    const current = readDiscovery(input)
    const { namespace, at, contradictions, records } = current
    this.#history = new CausalHistory(
      namespace,
      previous === undefined ? undefined : previous.#history,
    )
    this.belief = new BeliefRound(
      {
        namespace,
        at,
        contradictions,
        records: records.map(({ createdAt, record }) => ({ createdAt, record })),
      },
      previous?.belief,
    )
    applyCorrections(
      this.#history,
      current,
      previous === undefined ? undefined : previous.#snapshot,
    )
    const { window, origins } = discoverySources(current)
    const { beliefs } = this.belief
    const verdicts = [...readVerdicts(decide(this.belief)).values()]
    this.concept = freezeProjection(this.belief.discoverConcepts(verdicts))
    this.causal = freezeProjection(this.#history.discover(window, beliefs))
    this.#snapshot = {
      window,
      at,
      origins,
      beliefs,
      concepts: this.concept.discovery.candidates,
      verdicts,
    }
    this.policy = freezeProjection(this.#history.policyHints(this.#snapshot))
    this.feedback = freezeProjection(
      this.#history.previewLayerFeedback(this.#snapshot, pressure(this.belief, previous)),
    )
    this.stability = freezeProjection(layerStability(this, previous))
    Object.freeze(this)
  }

  surfacePolicyHints(limit?: number) {
    return this.#history.surfacePolicyHints(this.#snapshot, limit)
  }

  invalidations() {
    return this.#history.invalidations()
  }

  policyRetractions() {
    return this.#history.policyRetractions()
  }
}
