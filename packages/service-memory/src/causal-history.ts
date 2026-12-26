import { Schema } from "effect"
import { captureFields, validId } from "./belief-input.ts"
import { discoverCausalPatterns, summarizeCausalPatterns } from "./causal-discovery.ts"
import type { CausalTopology } from "./causal-edges.ts"
import {
  CausalReference,
  CausalRemoval,
  type BeliefResolution,
  type CausalDiscovery,
  type CausalEvidenceMode,
  type CausalInvalidation,
  type CausalPattern,
  type CausalWindow,
  type PolicyDiscovery,
  type PolicyInput,
  type SurfacedPolicyHint,
} from "./generated/memory.ts"
import { compareUtf8 } from "./lexical.ts"
import { readPolicyInput } from "./policy-input.ts"
import { buildPolicyHints } from "./policy-hints.ts"
import { selectPolicyHints, policyLimit } from "./policy-surface.ts"
import { textOf } from "./semantic-words.ts"

const decodeReference = Schema.decodeUnknownSync(CausalReference)
const decodeRemoval = Schema.decodeUnknownSync(CausalRemoval, { onExcessProperty: "error" })
type Source = Omit<CausalInvalidation, "reason" | "invalidatedAt">
type Veto = { audit: CausalInvalidation; latest: Source }

function sameIds(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((id, i) => id === b[i])
}

// @aura-source src/causal.rs:L278-L294
function rememberSource(pattern: CausalPattern): Source {
  const { namespace, id, key, causeBeliefId, effectBeliefId, causeRecordIds, effectRecordIds } =
    pattern
  return {
    namespace,
    id,
    key,
    causeBeliefId,
    effectBeliefId,
    causeRecordIds: Object.freeze([...causeRecordIds]),
    effectRecordIds: Object.freeze([...effectRecordIds]),
  }
}

// @aura-source src/causal.rs:L418-L466
export class CausalHistory {
  readonly #namespace: string
  #current = new Map<string, Source>()
  readonly #invalid = new Map<string, Veto>()
  #mode: CausalEvidenceMode = "StrictRepeatedWindows"
  #busy = false

  constructor(namespace: string) {
    if (!validId(textOf(namespace))) throw new TypeError("Invalid causal history namespace")
    this.#namespace = namespace
  }

  #update<T>(apply: () => T) {
    if (this.#busy) throw new Error("Reentrant causal history update")
    this.#busy = true
    try {
      return apply()
    } finally {
      this.#busy = false
    }
  }

  #checkScope(scope: string) {
    if (scope !== this.#namespace) throw new TypeError("Mismatched causal history namespace")
  }

  // @aura-source src/causal.rs:L651-L703
  // @aura-issue UP-053 (docs/references/upstream-issues.md#up-053)
  discover(
    window: CausalWindow,
    beliefs: readonly BeliefResolution[] = [],
    mode: CausalEvidenceMode = "StrictRepeatedWindows",
    topology?: CausalTopology,
  ): CausalDiscovery {
    return this.#update(() => {
      const found = discoverCausalPatterns(window, beliefs, mode, topology)
      this.#checkScope(found.extraction.namespace)
      const next = new Map<string, Source>()
      const patterns = found.patterns.filter((pattern) => {
        const { id, key } = pattern
        const previous = this.#invalid.get(id)?.latest ?? this.#current.get(id)
        if (previous && key !== previous.key) throw new TypeError("Causal pattern ID collision")
        next.set(id, rememberSource(pattern))
        return !this.#invalid.has(id)
      })
      // @aura-source src/causal.rs:L733-L786
      // @aura-issue UP-054 (docs/references/upstream-issues.md#up-054)
      const result =
        patterns.length === found.patterns.length
          ? found
          : { ...found, patterns, ...summarizeCausalPatterns(patterns) }
      // @aura-source src/causal.rs:L693-L700
      for (const [id, source] of next) {
        const veto = this.#invalid.get(id)
        if (veto) veto.latest = source
      }
      this.#current = next
      this.#mode = found.mode
      return result
    })
  }

  // @aura-source src/policy.rs:L270-L348
  // @aura-issue UP-053 (docs/references/upstream-issues.md#up-053)
  #policies(
    input: PolicyInput,
    topology: CausalTopology | undefined,
    view: "audit" | "surface",
  ): PolicyDiscovery {
    return this.#update(() => {
      const snapshot = readPolicyInput(input, this.#mode, topology)
      this.#checkScope(snapshot.namespace)
      if (snapshot.patterns.length !== this.#current.size)
        throw new TypeError("Refresh causal discovery before requesting hints")
      const active = snapshot.patterns.filter((p) => {
        const source = this.#current.get(p.id)
        if (
          !source ||
          source.key !== p.key ||
          !sameIds(p.causeRecordIds, source.causeRecordIds) ||
          !sameIds(p.effectRecordIds, source.effectRecordIds)
        )
          throw new TypeError("Mismatched causal sources for policy")
        return !this.#invalid.has(p.id)
      })
      return buildPolicyHints(snapshot, active, view)
    })
  }

  policyHints(input: PolicyInput, topology?: CausalTopology): PolicyDiscovery {
    return this.#policies(input, topology, "audit")
  }

  // @aura-source src/epistemic_runtime.rs:L811-L817
  // @aura-source src/aura.rs:L9704-L9725
  surfacePolicyHints(
    input: PolicyInput,
    limit = policyLimit,
    topology?: CausalTopology,
  ): readonly SurfacedPolicyHint[] {
    if (!Number.isSafeInteger(limit) || limit < 0) throw new RangeError("Invalid policy limit")
    const { hints } = this.#policies(input, topology, "surface")
    return selectPolicyHints(hints, this.#namespace, limit)
  }

  active(): readonly CausalReference[] {
    const current: CausalReference[] = []
    for (const { namespace, id, key } of this.#current.values()) {
      if (!this.#invalid.has(id)) current.push({ namespace, id, key })
    }
    return current
  }

  invalidations(): readonly CausalInvalidation[] {
    return [...this.#invalid.values()].map((v) => v.audit).sort((a, b) => compareUtf8(a.key, b.key))
  }

  // @aura-source src/causal.rs:L533-L552
  // @aura-source src/aura.rs:L9593-L9619
  invalidate(target: CausalReference, at: number, reason = "manual_invalidation"): boolean {
    return this.#update(() => {
      const { namespace, id, key } = decodeReference(captureFields(target))
      this.#checkScope(namespace)
      if (!Number.isFinite(at) || at < 0 || !validId(textOf(reason)))
        throw new TypeError("Invalid causal correction")
      const prior = this.#invalid.get(id)
      const source = prior?.audit ?? this.#current.get(id)
      if (!source || source.key !== key) return false
      if (prior && at < prior.audit.invalidatedAt)
        throw new RangeError("Out-of-order causal correction")
      this.#invalid.set(id, {
        audit: Object.freeze({ ...source, reason, invalidatedAt: at }),
        latest: prior?.latest ?? source,
      })
      return true
    })
  }

  retract(target: CausalReference, at: number): boolean {
    return this.invalidate(target, at, "manual_retraction")
  }

  // @aura-source src/causal.rs:L469-L503
  // @aura-source src/aura.rs:L5042-L5062
  removeRecordProvenance(input: CausalRemoval): readonly string[] {
    return this.#update(() => {
      const { namespace, recordId, beliefIds } = decodeRemoval(
        captureFields(input, { lists: ["beliefIds"] }),
      )
      this.#checkScope(namespace)
      if (!validId(recordId) || !beliefIds.every(validId))
        throw new TypeError("Invalid removed provenance")
      const removed = new Set<string>()
      const beliefs = new Set(beliefIds)
      const collect = (source: Source) => {
        if (
          source.causeRecordIds.includes(recordId) ||
          source.effectRecordIds.includes(recordId) ||
          (source.causeBeliefId !== null && beliefs.has(source.causeBeliefId)) ||
          (source.effectBeliefId !== null && beliefs.has(source.effectBeliefId))
        )
          removed.add(source.id)
      }
      this.#current.forEach(collect)
      for (const veto of this.#invalid.values()) {
        collect(veto.latest)
        const { audit } = veto
        if (removed.has(audit.id)) continue
        if (audit.causeRecordIds.includes(recordId) || audit.effectRecordIds.includes(recordId)) {
          veto.audit = Object.freeze({
            ...audit,
            causeRecordIds: Object.freeze(audit.causeRecordIds.filter((id) => id !== recordId)),
            effectRecordIds: Object.freeze(audit.effectRecordIds.filter((id) => id !== recordId)),
          })
        }
      }
      for (const id of removed) {
        this.#current.delete(id)
        this.#invalid.delete(id)
      }
      return [...removed].sort(compareUtf8)
    })
  }
}
