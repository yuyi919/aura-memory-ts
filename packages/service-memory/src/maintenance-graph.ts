// @aura-source src/graph.rs:L228-L405
import { Cause, Effect, Semaphore } from "effect"
import {
  consolidationThreshold,
  safeMergeGuard,
  selectMerge,
  type MergePolicy,
} from "./consolidation.ts"
import type { RecallNode } from "./expansion.ts"
import {
  appendGraphFrame,
  AuraGraphWriter,
  type ConsolidationReport,
  type ConsolidationFailure,
  type GraphRecord,
  type GraphMutation,
  type StorageError,
} from "./generated/memory.ts"
import { captureGraph, graphInput } from "./graph-input.ts"
import { dataFields, dataList, ownField } from "./list-input.ts"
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

// @aura-source src/graph.rs:L371-L405
function copyGraphRow(row: GraphRecord): GraphRecord {
  const tags = ownField(row.record, "tags")
  return {
    ...row,
    record: { ...row.record, ...(tags === undefined ? {} : { tags: [...tags] }) },
    connections: row.connections.map((edge) => ({ ...edge })),
    connectionTypes: row.connectionTypes.map((edge) => ({ ...edge })),
  }
}

// @aura-source src/aura.rs:L1092-L1111
function buildIndexes(input: readonly GraphRecord[], add: (row: GraphRecord) => GraphRecord) {
  const tags = new Map<string, Set<string>>()
  const index = new NgramIndex()
  for (const raw of decodeGraphRecords(dataList(input).map(captureGraph))) {
    const row = add(raw)
    const { id, content } = row.record
    for (const tag of ownField(row.record, "tags") ?? []) {
      const postings = tags.get(tag) ?? new Set<string>()
      postings.add(id)
      tags.set(tag, postings)
    }
    index.add(id, content)
  }
  return { tags, index }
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
  const { rows, aliases, add } = graphInput(namespace)
  if (typeof append !== "function") throw new RangeError("missing graph writer")
  const { tags, index } = buildIndexes(input, add)
  const exclusive = Semaphore.makeUnsafe(1)
  const writer = Effect.provideService(AuraGraphWriter, AuraGraphWriter.of({ append }))

  function snapshot(): GraphSnapshot {
    const records = Array.from(rows.values(), copyGraphRow)
    const nodes = records.map((row) => {
      const { record, strength, connections } = row
      const causedById = ownField(row, "causedById")
      return {
        namespace,
        id: record.id,
        strength,
        connections,
        ...(causedById === undefined ? {} : { causedById }),
      }
    })
    return {
      records,
      nodes,
      tags: new Map(Array.from(tags, ([key, ids]) => [key, new Set(ids)])),
      aura: new Map(aliases),
      ngram: new Set(index.keys()),
    }
  }

  function apply(
    change: GraphChange,
    policy: MergePolicy = "safe",
  ): Effect.Effect<void, InputError | StorageError> {
    if (policy !== "safe" && policy !== "compat")
      return Effect.fail(new InputError({ reason: "Invalid merge policy" }))
    // Capture the requested IDs before an async permit wait. Plan against
    // the latest rows only after the preceding write has finished.
    let request: GraphMutation
    try {
      request = decodeGraphMutation(dataFields(change))
    } catch {
      return Effect.fail(new InputError({ reason: "Invalid graph change" }))
    }
    const keepId = ownField(request, "keepId")
    if (!hasText(request.removeId) || (keepId !== undefined && !hasText(keepId))) {
      return Effect.fail(new InputError({ reason: "Invalid graph identifier" }))
    }
    return Effect.suspend(() => {
      if (policy === "safe" && request.kind === "merge" && keepId !== undefined) {
        const keep = rows.get(keepId)
        const removed = rows.get(request.removeId)
        if (keep && removed && !safeMergeGuard(rows.values())(keep, removed))
          return Effect.fail(new InputError({ reason: "Unsafe graph merge" }))
      }
      return commitFrame(request)
    }).pipe(exclusive.withPermits(1))
  }

  // Both entry points hold the same permit. A pass must not acquire it again.
  function commitFrame(request: GraphMutation) {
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
        upserts: frame.upserts.map(copyGraphRow),
      }).pipe(writer)
      // @aura-source src/graph.rs:L243-L293
      return Effect.map(submit, () => {
        index.remove(removeId)
        if (removed) {
          for (const tag of ownField(removed.record, "tags") ?? []) tags.get(tag)?.delete(removeId)
          const alias = ownField(removed, "auraId")
          if (alias !== undefined) aliases.delete(alias)
        }
        rows.delete(removeId)
        // Like the upstream graph helper, keep empty tag buckets and do not
        // backfill postings for tags inherited by a survivor.
        for (const row of updated) rows.set(row.record.id, row)
      }).pipe(Effect.uninterruptible)
    })
  }

  // @aura-source src/consolidation.rs:L16-L151
  /** Run one hard-merge pass in the supplied signature order. Writes one frame per merge. */
  function consolidate(
    policy: MergePolicy = "safe",
  ): Effect.Effect<ConsolidationReport, InputError | StorageError> {
    if (policy !== "safe" && policy !== "compat")
      return Effect.fail(new InputError({ reason: "Invalid merge policy" }))
    return Effect.gen(function* () {
      // Capture pairs once, after preceding writes. This graph is scoped to one namespace.
      const pairs = index.pairsInIndexOrder(consolidationThreshold)
      const allowed = policy === "safe" ? safeMergeGuard(rows.values()) : undefined
      const mergedIds: string[] = []
      const failures: ConsolidationFailure[] = []
      for (const { left, right } of pairs) {
        // A prior merge can change level, importance, or conflicting edges.
        const a = rows.get(left)
        const b = rows.get(right)
        if (!a || !b || (allowed && !allowed(a, b))) continue
        const selection = selectMerge(a, b)
        if (!selection) continue
        yield* commitFrame({ kind: "merge", ...selection }).pipe(
          Effect.map(() => {
            mergedIds.push(selection.removeId)
          }),
          Effect.catchCause((cause) => {
            // A writer's finalizer may also interrupt or die. Recover only
            // when the entire failure consists of typed storage errors.
            const messages: string[] = []
            for (const reason of cause.reasons) {
              if (!Cause.isFailReason(reason) || reason.error._tag !== "StorageError")
                return Effect.failCause(cause)
              messages.push(reason.error.reason)
            }
            if (!messages.length) return Effect.failCause(cause)
            return Effect.sync(() => {
              failures.push({ ...selection, reason: messages.join("\n") })
            })
          }),
        )
      }
      return { checked: pairs.length, merged: mergedIds.length, mergedIds, failures }
    }).pipe(exclusive.withPermits(1))
  }
  return { snapshot, apply, consolidate }
}
