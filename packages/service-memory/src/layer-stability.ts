import type { BeliefRound } from "./belief-round.ts"
import type {
  CausalDiscovery,
  LayerDelta,
  LayerStability,
  PolicyDiscovery,
  WinnerConceptReport,
} from "./generated/memory.ts"

type Layers = {
  readonly belief: BeliefRound
  readonly concept: WinnerConceptReport
  readonly causal: CausalDiscovery
  readonly policy: PolicyDiscovery
}

// @aura-source src/background_brain.rs:L454-L482
// @aura-source src/maintenance_service.rs:L244-L312
function delta(now: readonly string[], then: readonly string[] = []): LayerDelta {
  const current = new Set(now),
    prior = new Set(then)
  let retained = 0
  for (const id of current) if (prior.has(id)) retained++
  const added = current.size - retained,
    dropped = prior.size - retained
  return {
    retained,
    added,
    dropped,
    churn: Math.fround(Math.fround(added + dropped) / Math.fround(Math.max(1, current.size))),
  }
}

// @aura-issue UP-105 (docs/references/upstream-issues.md#up-105)
export function layerStability(now: Layers, then?: Layers): LayerStability {
  const keyOf = ({ key }: { key: string }) => key
  const idOf = ({ beliefId }: { beliefId: string }) => beliefId
  return {
    belief: delta(now.belief.beliefs.map(idOf), then?.belief.beliefs.map(idOf)),
    concept: delta(
      now.concept.discovery.candidates.map(keyOf),
      then?.concept.discovery.candidates.map(keyOf),
    ),
    causal: delta(now.causal.patterns.map(keyOf), then?.causal.patterns.map(keyOf)),
    policy: delta(now.policy.hints.map(keyOf), then?.policy.hints.map(keyOf)),
  }
}
