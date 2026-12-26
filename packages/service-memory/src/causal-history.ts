import { Schema } from "effect"
import { captureFields, validId } from "./belief-input.ts"
import { discoverCausalPatterns, summarizeCausalPatterns } from "./causal-discovery.ts"
import type { CausalTopology } from "./causal-edges.ts"
import {
  CausalReference,
  CausalRemoval,
  DiscoveryRetraction,
  PolicyReference,
  type PolicyActionKind,
  type PolicyHint,
  type PolicyRetraction,
  type BeliefResolution,
  type CausalDiscovery,
  type CausalEvidenceMode,
  type CausalInvalidation,
  type CausalPattern,
  type CausalWindow,
  type FeedbackVolatility,
  type FeedbackReview,
  type PolicyDiscovery,
  type PolicyInput,
  type SurfacedPolicyHint,
} from "./generated/memory.ts"
import { compareUtf8 } from "./lexical.ts"
import { dataFields, dataList } from "./list-input.ts"
import { feedbackTargets, feedbackPattern } from "./feedback-input.ts"
import { applyLayerFeedback } from "./layer-feedback.ts"
import { readPolicyInput } from "./policy-input.ts"
import { buildPolicyHints } from "./policy-hints.ts"
import { selectPolicyHints, policyLimit } from "./policy-surface.ts"
import { textOf } from "./semantic-words.ts"

const decodeReference = Schema.decodeUnknownSync(CausalReference)
const decodeTarget = Schema.decodeUnknownSync(PolicyReference)
const decodeRequest = Schema.decodeUnknownSync(DiscoveryRetraction)
const decodeRemoval = Schema.decodeUnknownSync(CausalRemoval, { onExcessProperty: "error" })
type Source = Omit<CausalInvalidation, "reason" | "invalidatedAt">
type Correction = {
  latest: Source
  audit: CausalInvalidation | null
  withdrawn: Map<PolicyActionKind, PolicyRetraction>
}

// @aura-source src/policy.rs:L613-L633
function causalIdOf(hint: PolicyHint) {
  const [id] = hint.triggerCausalIds
  if (!id || hint.triggerCausalIds.length !== 1)
    throw new TypeError("Missing unique policy trigger")
  return id
}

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
  readonly #corrections = new Map<string, Correction>()
  #mode: CausalEvidenceMode = "StrictRepeatedWindows"
  #busy = false

  constructor(namespace: string, previous?: CausalHistory) {
    if (!validId(textOf(namespace))) throw new TypeError("Invalid causal history namespace")
    this.#namespace = namespace
    if (previous === undefined) return
    if (previous.#busy) throw new Error("Cannot fork a pending causal update")
    this.#checkScope(previous.#namespace)
    this.#current = new Map(previous.#current)
    this.#mode = previous.#mode
    for (const [id, correction] of previous.#corrections)
      this.#corrections.set(id, { ...correction, withdrawn: new Map(correction.withdrawn) })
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
        const previous = this.#corrections.get(id)?.latest ?? this.#current.get(id)
        if (previous && key !== previous.key) throw new TypeError("Causal pattern ID collision")
        next.set(id, rememberSource(pattern))
        return !this.#corrections.get(id)?.audit
      })
      // @aura-source src/causal.rs:L733-L786
      // @aura-issue UP-054 (docs/references/upstream-issues.md#up-054)
      const result =
        patterns.length === found.patterns.length
          ? found
          : { ...found, patterns, ...summarizeCausalPatterns(patterns) }
      // @aura-source src/causal.rs:L693-L700
      for (const [id, source] of next) {
        const correction = this.#corrections.get(id)
        if (correction) correction.latest = source
      }
      this.#current = next
      this.#mode = found.mode
      return result
    })
  }

  // @aura-source src/policy.rs:L270-L348
  // @aura-issue UP-053 (docs/references/upstream-issues.md#up-053)
  #policies(input: PolicyInput, topology: CausalTopology | undefined, view: "audit" | "surface") {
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
      return !this.#corrections.get(p.id)?.audit
    })
    // @aura-issue UP-065 (docs/references/upstream-issues.md#up-065)
    const policy = buildPolicyHints(snapshot, active, view, (hint) => {
      const withdrawn = this.#corrections.get(causalIdOf(hint))?.withdrawn.get(hint.actionKind)
      if (withdrawn && (withdrawn.key !== hint.key || withdrawn.id !== hint.id))
        throw new TypeError("Inconsistent policy identity")
      return !withdrawn
    })
    return { snapshot, active, policy }
  }

  // @aura-source src/maintenance_service.rs:L474-L506
  previewLayerFeedback(
    input: PolicyInput,
    previous: readonly FeedbackVolatility[],
    topology?: CausalTopology,
  ): FeedbackReview {
    return this.#update(() => {
      const { snapshot, active, policy } = this.#policies(input, topology, "audit")
      const { namespace, at } = snapshot
      const targets = feedbackTargets(snapshot, previous)
      return {
        namespace,
        at,
        // @aura-issue UP-109 (docs/references/upstream-issues.md#up-109)
        ...applyLayerFeedback(
          targets,
          policy.hints,
          active
            .filter((p) => !snapshot.blocked.has(p.id) || p.score.assessment.state === "Rejected")
            .map(feedbackPattern),
        ),
      }
    })
  }

  policyHints(input: PolicyInput, topology?: CausalTopology): PolicyDiscovery {
    return this.#update(() => this.#policies(input, topology, "audit").policy)
  }

  // @aura-source src/epistemic_runtime.rs:L811-L817
  // @aura-source src/aura.rs:L9704-L9725
  surfacePolicyHints(
    input: PolicyInput,
    limit = policyLimit,
    topology?: CausalTopology,
  ): readonly SurfacedPolicyHint[] {
    if (!Number.isSafeInteger(limit) || limit < 0) throw new RangeError("Invalid policy limit")
    return this.#update(() => {
      const { hints } = this.#policies(input, topology, "surface").policy
      return selectPolicyHints(hints, this.#namespace, limit)
    })
  }

  // @aura-source src/policy.rs:L254-L261
  // @aura-source src/aura.rs:L9636-L9659
  // @aura-issue UP-065 (docs/references/upstream-issues.md#up-065)
  retractPolicyHint(
    input: PolicyInput,
    target: PolicyReference,
    reason = "manual_retraction",
    topology?: CausalTopology,
  ): boolean {
    return this.#update(() =>
      this.#withdraw(input, [{ target: decodeTarget(captureFields(target)), reason }], topology),
    )
  }

  // @aura-source src/policy.rs:L254-L261
  // @aura-issue UP-065 (docs/references/upstream-issues.md#up-065)
  retractPolicyHints(
    input: PolicyInput,
    requests: readonly DiscoveryRetraction[],
    topology?: CausalTopology,
  ): boolean {
    return this.#update(() => {
      const batch = dataList(requests).map((value) => {
        const row = dataFields(value)
        row.target = dataFields(row.target)
        return decodeRequest(row)
      })
      return this.#withdraw(input, batch, topology)
    })
  }

  #withdraw(
    input: PolicyInput,
    requests: readonly DiscoveryRetraction[],
    topology: CausalTopology | undefined,
  ) {
    for (const { target, reason } of requests) {
      this.#checkScope(target.namespace)
      if (!validId(textOf(reason))) throw new TypeError("Invalid policy correction")
    }
    const { hints } = this.#policies(input, topology, "audit").policy
    const available = new Map(hints.map((h) => [h.id, h]))
    const pending = new Map<string, Correction>()
    for (const {
      target: { namespace, id, key, lastUpdated },
      reason,
    } of requests) {
      const hint = available.get(id)
      if (!hint || hint.key !== key || hint.lastUpdated !== lastUpdated) return false
      available.delete(id)
      const causalId = causalIdOf(hint)
      const latest = this.#current.get(causalId)
      if (!latest) throw new TypeError("Missing policy source")
      const prior = pending.get(causalId) ?? this.#corrections.get(causalId)
      const withdrawn = new Map(prior?.withdrawn)
      const { actionKind } = hint
      withdrawn.set(
        actionKind,
        Object.freeze({
          namespace,
          id,
          key,
          causalId,
          actionKind,
          retractedAt: lastUpdated,
          reason,
        }),
      )
      pending.set(causalId, { latest, audit: prior?.audit ?? null, withdrawn })
    }
    for (const [id, entry] of pending) this.#corrections.set(id, entry)
    return true
  }

  policyRetractions(): readonly PolicyRetraction[] {
    return [...this.#corrections.values()]
      .flatMap((c) => [...c.withdrawn.values()])
      .sort((a, b) => compareUtf8(a.key, b.key))
  }

  active(): readonly CausalReference[] {
    const current: CausalReference[] = []
    for (const { namespace, id, key } of this.#current.values()) {
      if (!this.#corrections.get(id)?.audit) current.push({ namespace, id, key })
    }
    return current
  }

  invalidations(): readonly CausalInvalidation[] {
    return [...this.#corrections.values()]
      .flatMap((v) => v.audit ?? [])
      .sort((a, b) => compareUtf8(a.key, b.key))
  }

  // @aura-source src/causal.rs:L533-L552
  // @aura-source src/aura.rs:L9593-L9619
  invalidate(target: CausalReference, at: number, reason = "manual_invalidation"): boolean {
    return this.#update(() => {
      const { namespace, id, key } = decodeReference(captureFields(target))
      this.#checkScope(namespace)
      if (!Number.isFinite(at) || at < 0 || !validId(textOf(reason)))
        throw new TypeError("Invalid causal correction")
      const prior = this.#corrections.get(id)
      const source = prior?.audit ?? this.#current.get(id)
      if (!source || source.key !== key) return false
      if (prior?.audit && at < prior.audit.invalidatedAt)
        throw new RangeError("Out-of-order causal correction")
      this.#corrections.set(id, {
        audit: Object.freeze({ ...source, reason, invalidatedAt: at }),
        latest: prior?.latest ?? source,
        withdrawn: prior?.withdrawn ?? new Map(),
      })
      return true
    })
  }

  // @aura-source src/aura.rs:L9622-L9625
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
      for (const correction of this.#corrections.values()) {
        collect(correction.latest)
        const { audit } = correction
        if (!audit || removed.has(audit.id)) continue
        if (audit.causeRecordIds.includes(recordId) || audit.effectRecordIds.includes(recordId)) {
          correction.audit = Object.freeze({
            ...audit,
            causeRecordIds: Object.freeze(audit.causeRecordIds.filter((id) => id !== recordId)),
            effectRecordIds: Object.freeze(audit.effectRecordIds.filter((id) => id !== recordId)),
          })
        }
      }
      for (const id of removed) {
        this.#current.delete(id)
        this.#corrections.delete(id)
      }
      return [...removed].sort(compareUtf8)
    })
  }
}
