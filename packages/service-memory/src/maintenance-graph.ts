// @aura-source src/graph.rs:L228-L405
import { Effect, Semaphore } from "effect"
import type { RecallNode } from "./expansion.ts"
import {
  appendGraphFrame,
  AuraGraphWriter,
  type GraphRecord,
  type GraphMutation,
  type StorageError,
} from "./generated/memory.ts"
import { planMutation } from "./graph-mutation.ts"
import { decodeGraphMutation, decodeGraphRecords, hasText, InputError } from "./model.ts"
import { NgramIndex } from "./ngram.ts"

export type GraphChange =
  | { readonly kind: "remove"; readonly removeId: string; readonly keepId?: never }
  | { readonly kind: "merge"; readonly removeId: string; readonly keepId: string }

export type GraphSnapshot = {
  readonly records: readonly GraphRecord[]
  readonly nodes: readonly RecallNode[]
  readonly tags: ReadonlyMap<string, ReadonlySet<string>>
  readonly aura: ReadonlyMap<string, string>
  readonly ngram: ReadonlySet<string>
}

function unit(value: number) {
  if (value < 0 || value > 1) throw new RangeError("expected a value in [0, 1]")
  return Math.fround(value)
}

function checkKeys(entries: readonly { readonly id: string }[]) {
  const keys = new Set<string>()
  for (const { id } of entries) {
    if (!hasText(id) || keys.has(id)) throw new RangeError("invalid or duplicate edge")
    keys.add(id)
  }
}

function validate(row: GraphRecord) {
  const { auraId, causedById, connections, connectionTypes, sourceType } = row
  if (
    (auraId !== undefined && !hasText(auraId)) ||
    (causedById !== undefined && !hasText(causedById)) ||
    /[\ud800-\udfff]/u.test(sourceType) ||
    connectionTypes.some(({ kind }) => /[\ud800-\udfff]/u.test(kind))
  )
    throw new RangeError("invalid graph metadata")
  checkKeys(connections)
  checkKeys(connectionTypes)
  return {
    ...row,
    strength: unit(row.strength),
    connections: connections.map(({ id, weight }) => ({ id, weight: unit(weight) })),
  }
}

// @aura-source src/aura.rs:L1092-L1111
function initialize(namespace: string, input: readonly GraphRecord[]) {
  const rows = new Map<string, GraphRecord>()
  const tags = new Map<string, Set<string>>()
  const aliases = new Map<string, string>()
  const index = new NgramIndex()
  for (const raw of decodeGraphRecords(input)) {
    const row = validate(raw)
    const { id, content } = row.record
    if (row.record.namespace !== namespace || rows.has(id)) {
      throw new RangeError("mixed namespace or duplicate record")
    }
    rows.set(id, row)
    if (row.auraId !== undefined) {
      if (aliases.has(row.auraId)) throw new RangeError("duplicate aura ID")
      aliases.set(row.auraId, id)
    }
    for (const tag of row.record.tags ?? []) {
      const postings = tags.get(tag) ?? new Set<string>()
      postings.add(id)
      tags.set(tag, postings)
    }
    index.add(id, content)
  }
  return { rows, tags, aliases, index }
}

// @aura-source src/graph.rs:L228-L241
// @aura-source src/graph.rs:L371-L405
/**
 * An isolated graph for an authorized, single-namespace batch. The caller
 * appends each frame atomically. It must not recursively mutate this graph.
 */
export function makeMaintenanceGraph(
  namespace: string,
  input: readonly GraphRecord[],
  append: typeof AuraGraphWriter.Service.append,
) {
  if (typeof namespace !== "string" || !hasText(namespace))
    throw new RangeError("invalid namespace")
  if (typeof append !== "function") throw new RangeError("missing graph writer")
  const { rows, tags, aliases, index } = initialize(namespace, input)
  const exclusive = Semaphore.makeUnsafe(1)
  const writer = Effect.provideService(AuraGraphWriter, AuraGraphWriter.of({ append }))

  function snapshot(): GraphSnapshot {
    const records = decodeGraphRecords([...rows.values()])
    const nodes = records.map(({ record, strength, connections, causedById }) => ({
      namespace,
      id: record.id,
      strength,
      connections,
      ...(causedById === undefined ? {} : { causedById }),
    }))
    return {
      records,
      nodes,
      tags: new Map(Array.from(tags, ([key, ids]) => [key, new Set(ids)])),
      aura: new Map(aliases),
      ngram: new Set(index.keys()),
    }
  }

  function apply(change: GraphChange): Effect.Effect<void, InputError | StorageError> {
    // Capture the requested IDs before an async permit wait. Plan against
    // the latest rows only after the preceding write has finished.
    let request: GraphMutation
    try {
      request = decodeGraphMutation(change)
    } catch {
      return Effect.fail(new InputError({ reason: "Invalid graph change" }))
    }
    if (!hasText(request.removeId) || (request.keepId !== undefined && !hasText(request.keepId))) {
      return Effect.fail(new InputError({ reason: "Invalid graph identifier" }))
    }
    const plan = Effect.try({
      try: () => planMutation(namespace, rows, request),
      catch: () => new InputError({ reason: "Invalid graph change" }),
    })
    return Effect.flatMap(plan, (patch) => {
      if (!patch) return Effect.void
      const { frame, updated, removed, removeId } = patch
      // Give the host its own copy. No live mutation precedes the durable write.
      const submit = appendGraphFrame({
        ...frame,
        upserts: decodeGraphRecords(frame.upserts),
      }).pipe(writer)
      // @aura-source src/graph.rs:L243-L293
      return Effect.map(submit, () => {
        index.remove(removeId)
        for (const tag of removed?.record.tags ?? []) tags.get(tag)?.delete(removeId)
        if (removed?.auraId !== undefined) aliases.delete(removed.auraId)
        rows.delete(removeId)
        // Like the upstream graph helper, keep empty tag buckets and do not
        // backfill postings for tags inherited by a survivor.
        for (const row of updated) rows.set(row.record.id, row)
      }).pipe(Effect.uninterruptible)
    }).pipe(exclusive.withPermits(1))
  }
  return { snapshot, apply }
}
