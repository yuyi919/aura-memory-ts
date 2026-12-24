import { Effect, Schema } from "effect"
import * as Spec from "./generated/memory.ts"

// @aura-source src/record.rs:L35-L91
// Reject lone surrogates. Rust strings only contain Unicode scalar values.
function hasText(value: string): boolean {
  return /[^\p{White_Space}\s]/u.test(value) && !/[\ud800-\udfff]/u.test(value)
}

export class InputError extends Schema.TaggedError<InputError>()("InputError", {
  reason: Schema.String,
}) {}

function decoder<S extends Schema.Constraint>(schema: S, reason: string) {
  const decode = Schema.decodeUnknownEffect(schema, { onExcessProperty: "error" })
  return (value: unknown) => Effect.mapError(decode(value), () => new InputError({ reason }))
}

// @aura-source src/record.rs:L305-L325
const record = Spec.MemoryRecord.check(
  Schema.makeFilter(
    ({ id, namespace, content }) =>
      (hasText(id) && hasText(namespace) && hasText(content)) ||
      "Expected nonblank id, namespace and content",
  ),
  Schema.makeFilter(
    ({ validFrom, validUntil }) =>
      validFrom === undefined ||
      validUntil === undefined ||
      validFrom < validUntil ||
      "validFrom must precede validUntil",
  ),
)
export type MemoryRecord = Spec.MemoryRecord
export const decodeRecord = decoder(record, "Invalid record, text or validity interval")

// @aura-source src/lexical.rs:L218-L232
export const decodeSearchHits = Schema.decodeUnknownSync(
  Schema.Array(Schema.Struct({ record, score: Schema.Finite })),
  { onExcessProperty: "error" },
)

// @aura-source src/lexical.rs:L109-L134
const querySchema = Spec.RecallQuery.check(
  Schema.makeFilter(
    ({ namespace, query }) =>
      (hasText(namespace) && hasText(query)) || "Expected nonblank namespace and query",
  ),
)
export type RecallQuery = Spec.RecallQuery
export const decodeQuery = decoder(
  querySchema,
  "Expected a namespace, query, finite at and limit from 1 to 100",
)

// @aura-source src/context_capsule.rs:L17-L19
export const decodeBudget = decoder(
  Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 32_768 })),
  "Token budget must be an integer from 1 to 32768",
)
