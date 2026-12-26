import { Effect, Option } from "effect"
import { projectDynamics } from "./dynamics.ts"
import * as program from "./generated/memory.ts"
import {
  decodeDynamics,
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

// @aura-source src/record.rs:L364-L493
/** Read-only, trusted host snapshot. Eligibility uses the current strength. */
export function inspectMemoryDynamics(input: program.MemoryDynamicsInput) {
  return projectDynamics(decodeDynamics(input))
}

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
  return queryAt(input, Option.none())
}

function queryAt(input: RecallQuery, session: Option.Option<string>) {
  return Effect.flatMap(decodeTemporalQuery(input), (request) => program.recallAt(request, session))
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

// @aura-source src/aura.rs:L11081-L11133
/** Apply one trusted vote to an existing record. Missing keys return false. */
export function recordFeedback(
  namespace: string,
  id: string,
  useful: boolean,
): Effect.Effect<boolean, InputError | program.StorageError, program.AuraFeedback> {
  if (!validKey(namespace, id) || typeof useful !== "boolean")
    return Effect.fail(new InputError({ reason: "Expected a namespace, id and boolean feedback" }))
  return program.recordFeedback(namespace, id, useful)
}

// @aura-source src/aura.rs:L11100-L11105
// @aura-source src/aura.rs:L11135-L11153
/** Feedback counts and the last feedback timestamp in decimal Unix seconds. */
export function memoryFeedback(
  namespace: string,
  id: string,
): Effect.Effect<
  Option.Option<program.MemoryFeedback>,
  InputError | program.StorageError,
  program.AuraFeedback
> {
  if (!validKey(namespace, id))
    return Effect.fail(new InputError({ reason: "Expected a namespace and id" }))
  return program.memoryFeedback(namespace, id)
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
  return queryRanked(input, Option.none())
}

function queryRanked(input: program.StructuredQuery, session: Option.Option<string>) {
  return Effect.flatMap(decodeStructuredQuery(input), (request) =>
    program.recallProvenanceRanked(request, session),
  )
}

// @aura-source src/recall.rs:L895-L898
// @aura-source src/aura.rs:L5702-L5707
/** Bind an explicit session ID. Buffers live only in the provided temporal Layer. */
export function makeRecallSession(id: string) {
  if (typeof id !== "string" || /[\ud800-\udfff]/u.test(id))
    throw new RangeError("invalid session id")
  const session = Option.some(id)
  return {
    recallAt: (input: RecallQuery) => queryAt(input, session),
    recallProvenanceRanked: (input: program.StructuredQuery) => queryRanked(input, session),
    end: () => program.endSession(id),
  }
}

// @aura-source src/graph.rs:L144-L158
/** Explicitly consolidate sessions inactive for more than 1800 seconds. */
export function cleanupStaleSessions() {
  return program.cleanupStaleSessions()
}
