// @aura-source src/consolidation.rs:L12-L190
import { importance, routeStateOf } from "./dynamics.ts"
import type { GraphRecord } from "./generated/memory.ts"
import { sourceTypeRank } from "./guard.ts"
import { tokenize } from "./lexical.ts"
import { ownField } from "./list-input.ts"
import { isConsequenceTag } from "./model.ts"

export type MergePolicy = "safe" | "compat"

export const consolidationThreshold = Math.fround(0.85)
export const consolidationSoftThreshold = Math.fround(0.5)

// @aura-source src/record.rs:L269-L280
// @aura-source src/record.rs:L246-L246
function score(row: GraphRecord) {
  return importance({
    level: row.level,
    strength: row.strength,
    activationCount: row.activationCount,
    connectionCount: row.connections.length,
    salience: ownField(row, "salience") ?? 0,
  })
}

// @aura-source src/consolidation.rs:L169-L190
// Lookup includes type-only edges. The relation check uses ASCII folding only.
function conflicts(row: GraphRecord, id: string) {
  const kind = row.connectionTypes.find((edge) => edge.id === id)?.kind
  return (
    kind !== undefined &&
    /contradict|conflict|refut/.test(kind.replace(/[A-Z]/g, (c) => c.toLowerCase()))
  )
}

// @aura-source src/consolidation.rs:L152-L167
// @aura-issue UP-001 (docs/references/upstream-issues.md#up-001)
function equivalent(left: string, right: string) {
  const a = new Set(tokenize(left))
  const b = new Set(tokenize(right))
  if (a.size !== b.size) return false
  for (const word of a) if (!b.has(word)) return false
  return true
}

// @aura-source src/graph.rs:L305-L393
function linkedIds(rows: Iterable<GraphRecord>) {
  const protectedIds = new Set<string>()
  for (const row of rows) {
    const { record, connections, connectionTypes } = row
    const causedById = ownField(row, "causedById"),
      auraId = ownField(row, "auraId")
    if (
      connections.length ||
      connectionTypes.length ||
      causedById !== undefined ||
      auraId !== undefined
    )
      protectedIds.add(record.id)
    if (causedById !== undefined) protectedIds.add(causedById)
    for (const edge of connections) protectedIds.add(edge.id)
    for (const edge of connectionTypes) protectedIds.add(edge.id)
  }
  return protectedIds
}

const sources = new Set(["recorded", "retrieved", "inferred", "generated"])

// @aura-issue UP-001 (docs/references/upstream-issues.md#up-001)
export function safeMergeGuard(rows: Iterable<GraphRecord>) {
  const linked = linkedIds(rows)
  return (left: GraphRecord, right: GraphRecord) => {
    const a = left.record
    const b = right.record
    // @aura-issue UP-003 (docs/references/upstream-issues.md#up-003)
    if (ownField(a, "pinned") !== false || ownField(b, "pinned") !== false) return false
    // @aura-issue UP-002 (docs/references/upstream-issues.md#up-002)
    if (
      ownField(a, "validFrom") !== ownField(b, "validFrom") ||
      ownField(a, "validUntil") !== ownField(b, "validUntil")
    )
      return false
    const aTags = ownField(a, "tags"),
      bTags = ownField(b, "tags")
    return (
      a.content === b.content &&
      !linked.has(a.id) &&
      !linked.has(b.id) &&
      left.level === right.level &&
      ownField(left, "salience") === ownField(right, "salience") &&
      left.sourceType === right.sourceType &&
      sources.has(left.sourceType) &&
      aTags?.length === bTags?.length &&
      (aTags ?? []).every((tag, i) => tag === bTags?.[i] && !isConsequenceTag(tag))
    )
  }
}

// @aura-source src/consolidation.rs:L57-L124
// @aura-issue UP-006 (docs/references/upstream-issues.md#up-006)
export function selectMerge(left: GraphRecord, right: GraphRecord) {
  const a = left.record
  const b = right.record
  if (conflicts(left, b.id) || conflicts(right, a.id)) return undefined
  const leftScar = routeStateOf(ownField(a, "tags") ?? []) === "Refuted"
  const rightScar = routeStateOf(ownField(b, "tags") ?? []) === "Refuted"
  if (leftScar && rightScar) return undefined

  if (!equivalent(a.content, b.content)) return undefined
  const leftRank = sourceTypeRank(left.sourceType)
  const rightRank = sourceTypeRank(right.sourceType)
  const keepLeft =
    leftScar ||
    (!rightScar && (leftRank !== rightRank ? leftRank > rightRank : score(left) >= score(right)))
  return keepLeft ? { keepId: a.id, removeId: b.id } : { keepId: b.id, removeId: a.id }
}
