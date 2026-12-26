// @aura-source src/concept.rs:L1834-L1888
import { Schema } from "effect"
import { captureFields, validId } from "./belief-input.ts"
import {
  ConceptCandidate,
  ConceptSurfaceOptions,
  type SurfacedConcept,
} from "./generated/memory.ts"
import { compareUtf8 } from "./lexical.ts"
import { captureList } from "./list-input.ts"
import { hasText } from "./model.ts"

const optionsFor = Schema.decodeUnknownSync(ConceptSurfaceOptions, { onExcessProperty: "error" })
const candidateFor = Schema.decodeUnknownSync(ConceptCandidate, { onExcessProperty: "error" })
const f32 = Math.fround

function measure(value: number, maximum = Infinity) {
  if (!Number.isFinite(f32(value)) || value < 0 || value > maximum)
    throw new RangeError("Invalid concept measure")
  return f32(value)
}

function identities(ids: readonly string[]) {
  const seen = new Set(ids)
  if (seen.size !== ids.length || !ids.every(validId))
    throw new TypeError("Invalid concept provenance")
  return seen
}

// @aura-source src/concept.rs:L182-L215
// @aura-issue UP-026 (docs/references/upstream-issues.md#up-026)
export function readCandidate(value: unknown) {
  const copy = captureFields(value, {
    lists: ["beliefIds", "recordIds", "unverifiedBeliefIds", "coreTerms", "shellTerms", "tags"],
  })
  const row = candidateFor(copy)
  if (
    !validId(row.namespace) ||
    !validId(row.id) ||
    !hasText(row.key) ||
    !hasText(row.semanticType)
  )
    throw new TypeError("Invalid concept identity")
  const beliefs = identities(row.beliefIds)
  identities(row.recordIds)
  for (const id of identities(row.unverifiedBeliefIds))
    if (!beliefs.has(id)) throw new TypeError("Unverified source missing from concept")
  for (const list of [row.tags, row.coreTerms, row.shellTerms])
    if (!list.every(hasText)) throw new TypeError("Invalid concept labels")
  return {
    ...row,
    abstractionScore: measure(row.abstractionScore, 1),
    confidence: measure(row.confidence, 1),
    supportMass: measure(row.supportMass),
    stability: measure(row.stability),
    cohesion: measure(row.cohesion, 1),
  }
}

// @aura-source src/concept.rs:L1891-L1929
// @aura-source src/epistemic_runtime.rs:L494-L524
// @aura-issue UP-028 (docs/references/upstream-issues.md#up-028)
function eligible(
  row: ConceptCandidate,
  scope: ConceptSurfaceOptions,
): SurfacedConcept | undefined {
  if (scope.namespace !== null && row.namespace !== scope.namespace) return
  if (scope.recordId !== undefined && !row.recordIds.includes(scope.recordId)) return
  if (!row.beliefIds.length || !row.recordIds.length) return
  if (!row.coreTerms.length && !row.tags.length) return
  if (row.state === "rejected" || (row.state === "candidate" && row.abstractionScore < f32(0.7)))
    return
  return {
    id: row.id,
    key: row.key,
    namespace: row.namespace,
    semanticType: row.semanticType,
    state: row.state,
    clusterSize: row.beliefIds.length,
    coreTerms: row.coreTerms,
    shellTerms: row.shellTerms,
    tags: row.tags,
    abstractionScore: row.abstractionScore,
    confidence: row.confidence,
    supportMass: row.supportMass,
    beliefIds: row.beliefIds,
    recordIds: row.recordIds,
    unverifiedBeliefIds: row.unverifiedBeliefIds,
  }
}

// @aura-source src/concept.rs:L1931-L1950
function rank(a: SurfacedConcept, b: SurfacedConcept) {
  return (
    b.abstractionScore - a.abstractionScore ||
    b.confidence - a.confidence ||
    b.clusterSize - a.clusterSize ||
    Number(b.state === "stable") - Number(a.state === "stable") ||
    compareUtf8(a.key, b.key)
  )
}

// @aura-source src/concept.rs:L139-L161
// @aura-source src/concept.rs:L1952-L1997
// @aura-source src/epistemic_runtime.rs:L485-L524
// @aura-source src/epistemic_runtime.rs:L819-L822
export function surfaceConcepts(
  candidates: readonly ConceptCandidate[],
  options: ConceptSurfaceOptions,
): readonly SurfacedConcept[] {
  const scope = optionsFor(captureFields(options, { optional: ["mode", "recordId", "limit"] }))
  Object.setPrototypeOf(scope, null)
  if (scope.namespace !== null && !validId(scope.namespace))
    throw new TypeError("Expected a namespace or explicit global scope")
  if (scope.recordId !== undefined && (scope.namespace === null || !validId(scope.recordId)))
    throw new TypeError("Record inspection requires a scoped identity")
  if (scope.mode !== "inspect" && scope.mode !== "limited") return []
  const cap = scope.recordId === undefined ? 10 : 3
  const limit = Math.min(cap, scope.limit ?? cap)
  if (limit === 0) return []
  const ids = new Set<string>()
  const keys = new Set<string>()
  const available: SurfacedConcept[] = []
  for (const row of captureList(candidates, readCandidate)) {
    // @aura-issue UP-027 (docs/references/upstream-issues.md#up-027)
    if (ids.has(row.id) || keys.has(row.key)) throw new TypeError("Ambiguous concept identity")
    ids.add(row.id)
    keys.add(row.key)
    const view = eligible(row, scope)
    if (view) available.push(view)
  }

  const selected: SurfacedConcept[] = []
  const counts = new Map<string, number>()
  for (const row of available.sort(rank)) {
    const count = counts.get(row.namespace) ?? 0
    if (count >= 5) continue
    selected.push(row)
    if (selected.length === limit) break
    counts.set(row.namespace, count + 1)
  }
  return selected
}
