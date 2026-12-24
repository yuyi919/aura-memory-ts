import { Effect } from "effect"
import * as program from "./generated/memory.ts"
import {
  decodeBudget,
  decodeQuery,
  decodeRememberInput,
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
