import { Effect, type Option } from "effect"
import * as program from "./generated/memory.ts"
import {
  decodeBudget,
  decodeQuery,
  decodeRememberInput,
  decodeTemporalQuery,
  decodeStructuredQuery,
  hasText,
  InputError,
  type MemoryRecord,
  type RecallQuery,
} from "./model.ts"
import { lexical, Storage } from "./storage.ts"

const withSearch = Effect.provideServiceEffect(program.AuraLexical, lexical)

// @aura-source src/api_groups.rs:L67-L124
// The first projection accepts caller IDs and scopes each request to a single namespace.
export function remember(input: MemoryRecord) {
  return Effect.flatMap(decodeRememberInput(input), program.remember).pipe(
    Effect.provideServiceEffect(program.AuraWriter, Storage),
  )
}

export function recall(input: RecallQuery) {
  return Effect.flatMap(decodeQuery(input), (query) => withSearch(program.recall(query)))
}

// @aura-source src/context_capsule.rs:L172-L188
export function contextCapsule(input: RecallQuery, tokenBudget: number) {
  return Effect.gen(function* () {
    const query = yield* decodeQuery(input)
    const budget = yield* decodeBudget(tokenBudget)
    return yield* withSearch(program.contextCapsule(query, budget))
  })
}

// @aura-source src/aura.rs:L3049-L3163
/** Business validity at a Unix second, including later corrections. No activation. */
export function recallAsOf(input: RecallQuery) {
  return Effect.flatMap(decodeTemporalQuery(input), program.recallAsOf)
}

/** System knowledge and business validity at a Unix second. Activates up to ten hits. */
export function recallAt(input: RecallQuery) {
  return Effect.flatMap(decodeTemporalQuery(input), program.recallAt)
}

function validKey(namespace: string, id: string) {
  return (
    typeof namespace === "string" && typeof id === "string" && hasText(namespace) && hasText(id)
  )
}

// @aura-source src/aura.rs:L1870-L1885
/** Read the write-time provenance snapshot, if channel stamping was enabled. */
export function memoryWriteStamp(
  namespace: string,
  id: string,
): Effect.Effect<
  Option.Option<program.WriteStamp>,
  InputError | program.StorageError,
  program.AuraTimeline
> {
  if (!validKey(namespace, id))
    return Effect.fail(new InputError({ reason: "Expected a namespace and id" }))
  return program.memoryWriteStamp(namespace, id)
}

// @aura-source src/aura.rs:L3165-L3198
export function memoryActivity(
  namespace: string,
  id: string,
): Effect.Effect<
  Option.Option<program.MemoryActivity>,
  InputError | program.StorageError,
  program.AuraTimeline
> {
  if (!validKey(namespace, id)) {
    return Effect.fail(new InputError({ reason: "Expected a namespace and id" }))
  }
  return program.memoryActivity(namespace, id)
}

// @aura-source src/aura.rs:L3002-L3047
/** Recall at the current time, activate the base page, then adjust by provenance. */
export function recallProvenanceRanked(input: program.StructuredQuery) {
  return Effect.flatMap(decodeStructuredQuery(input), program.recallProvenanceRanked)
}
