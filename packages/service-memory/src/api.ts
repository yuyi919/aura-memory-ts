import { Effect } from "effect"
import * as program from "./generated/memory.ts"
import {
  decodeBudget,
  decodeQuery,
  decodeRecord,
  type MemoryRecord,
  type RecallQuery,
} from "./model.ts"

// @aura-source src/api_groups.rs:L67-L124
// The first projection accepts caller IDs and scopes each request to a single namespace.
export function remember(input: MemoryRecord) {
  return Effect.flatMap(decodeRecord(input), program.remember)
}

export function recall(input: RecallQuery) {
  return Effect.flatMap(decodeQuery(input), program.recall)
}

// @aura-source src/context_capsule.rs:L172-L188
export function contextCapsule(input: RecallQuery, tokenBudget: number) {
  return Effect.gen(function* () {
    const query = yield* decodeQuery(input)
    const budget = yield* decodeBudget(tokenBudget)
    return yield* program.contextCapsule(query, budget)
  })
}
