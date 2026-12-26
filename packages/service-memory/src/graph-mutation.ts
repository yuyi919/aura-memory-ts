// @aura-source src/graph.rs:L228-L405
import type { GraphRecord, GraphMutation, GraphFrame } from "./generated/memory.ts"
import { maxConnections } from "./association.ts"
import { ownField } from "./list-input.ts"

const f32 = Math.fround

// @aura-source src/graph.rs:L305-L369
function merge(keep: GraphRecord, removed: GraphRecord): GraphRecord {
  const tags = [...(ownField(keep.record, "tags") ?? [])]
  for (const tag of ownField(removed.record, "tags") ?? []) {
    if (!tags.includes(tag)) tags.push(tag)
  }

  // The limit applies before looking up a weight, even for a shared key.
  // A link to the removed row still occupies a slot during transfer.
  const weights = new Map(keep.connections.map(({ id, weight }) => [id, weight]))
  const kinds = new Map(keep.connectionTypes.map(({ id, kind }) => [id, kind]))
  const other = new Map(removed.connectionTypes.map(({ id, kind }) => [id, kind]))
  for (const { id, weight } of removed.connections) {
    if (weights.size >= maxConnections) break
    if (id === keep.record.id) continue
    weights.set(id, Math.max(weights.get(id) ?? 0, weight))
    const kind = other.get(id)
    if (kind !== undefined && !kinds.has(id)) kinds.set(id, kind)
  }

  const activationCount = keep.activationCount + removed.activationCount
  if (activationCount > 0xffff_ffff) throw new RangeError("activation count exceeds u32")
  return {
    ...keep,
    record: tags.length ? { ...keep.record, tags } : keep.record,
    level: Math.max(keep.level, removed.level),
    strength: Math.min(1, f32(keep.strength + f32(f32(0.3) * removed.strength))),
    activationCount,
    connections: Array.from(weights, ([id, weight]) => ({ id, weight })),
    connectionTypes: Array.from(kinds, ([id, kind]) => ({ id, kind })),
  }
}

// @aura-source src/graph.rs:L268-L289
// @aura-source src/graph.rs:L371-L393
function withoutReference(row: GraphRecord, target: string): GraphRecord {
  const causedById = ownField(row, "causedById")
  if (
    causedById !== target &&
    !row.connections.some((edge) => edge.id === target) &&
    !row.connectionTypes.some((edge) => edge.id === target)
  )
    return row
  const result = {
    ...row,
    connections: row.connections.filter(({ id }) => id !== target),
    connectionTypes: row.connectionTypes.filter(({ id }) => id !== target),
  }
  if (causedById === target) Reflect.deleteProperty(result, "causedById")
  return result
}

// @aura-source src/graph.rs:L228-L241
// @aura-source src/graph.rs:L296-L405
// Keep the durable frame separate from the live patch. A plain deletion
// journals only the tombstone. A merge also upserts all affected survivors.
export function planMutation(
  namespace: string,
  rows: ReadonlyMap<string, GraphRecord>,
  request: GraphMutation,
) {
  const { kind, removeId } = request
  const keepId = ownField(request, "keepId")
  const removed = rows.get(removeId)
  let survivor: GraphRecord | undefined
  if (kind === "merge") {
    if (keepId === undefined || keepId === removeId)
      throw new RangeError("expected two distinct IDs")
    const keep = rows.get(keepId)
    if (!keep || !removed) return undefined
    survivor = merge(keep, removed)
  } else if (keepId !== undefined) throw new RangeError("unexpected survivor")

  const updated: GraphRecord[] = []
  for (const [id, row] of rows) {
    if (id === removeId) continue
    const next = withoutReference(survivor && id === keepId ? survivor : row, removeId)
    if (next !== row) updated.push(next)
  }
  const frame: GraphFrame = {
    namespace,
    deletes: [removeId],
    upserts: survivor ? updated : [],
  }
  return { frame, updated, removeId, removed }
}
