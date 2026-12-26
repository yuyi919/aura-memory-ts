import { Effect, Schema } from "effect"
import * as Spec from "./generated/memory.ts"
import { ownField } from "./list-input.ts"

// @aura-source src/record.rs:L35-L91
// Reject lone surrogates. Rust strings only contain Unicode scalar values.
export function hasText(value: string): boolean {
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
const recordShape = Spec.MemoryRecord.check(
  Schema.makeFilter((input) => {
    const tags = ownField(input, "tags")
    return !tags || tags.every((tag) => !/[\ud800-\udfff]/u.test(tag)) || "Malformed Unicode tag"
  }),
  Schema.makeFilter(
    ({ id, namespace, content }) =>
      (hasText(id) && hasText(namespace) && hasText(content)) ||
      "Expected nonblank id, namespace and content",
  ),
  Schema.makeFilter((input) => {
    const validFrom = ownField(input, "validFrom")
    const validUntil = ownField(input, "validUntil")
    return (
      validFrom === undefined ||
      validUntil === undefined ||
      validFrom < validUntil ||
      "validFrom must precede validUntil"
    )
  }),
)
// @aura-source src/record.rs:L40-L45
// @aura-issue UP-004 (docs/references/upstream-issues.md#up-004)
const record = Schema.Unknown.check(
  Schema.makeFilter(
    (input) =>
      typeof input !== "object" ||
      input === null ||
      !("pinned" in input) ||
      Object.hasOwn(input, "pinned") ||
      "Expected an explicit pin",
  ),
).pipe(Schema.decodeTo(recordShape))
export type MemoryRecord = Spec.MemoryRecord

// @aura-source src/recall.rs:L1958-L1965
export const decodeRerankEvidence = Schema.decodeUnknownSync(
  Schema.Struct({ ...Spec.RerankEvidence.fields, records: Schema.Array(record) }),
  { onExcessProperty: "error" },
)
export const decodeRerankHits = Schema.decodeUnknownSync(
  Schema.Array(Schema.Struct({ record, score: Spec.Hit.fields.score })),
  { onExcessProperty: "error" },
)

// @aura-source src/learner.rs:L560-L602
// @aura-source src/storage.rs:L241-L254
export const decodeLearningWindow = Schema.decodeUnknownSync(
  Schema.Struct({
    ...Spec.LearningWindow.fields,
    headers: Schema.Array(Schema.Struct({ ...Spec.LearningHeader.fields, record })),
  }),
  { onExcessProperty: "error" },
)

// @aura-source src/cortex.rs:L47-L69
export const decodeReflexPayload = Schema.decodeUnknownSync(
  Schema.Struct({ ...Spec.ReflexPayload.fields, record }),
  { onExcessProperty: "error" },
)
const parseRecord = Schema.decodeUnknownSync(record, { onExcessProperty: "error" })
export function decodeRecord(input: unknown): Effect.Effect<MemoryRecord, InputError> {
  // Capture the caller's fields before a storage layer can suspend.
  try {
    return Effect.succeed(parseRecord(input))
  } catch {
    return Effect.fail(new InputError({ reason: "Invalid record, text or validity interval" }))
  }
}

// @aura-source src/record.rs:L35-L51
// @aura-source src/record.rs:L93-L139
export const decodeDynamics = Schema.decodeUnknownSync(
  Spec.MemoryDynamicsInput.check(
    Schema.makeFilter(
      ({ tags, semanticType, salience }) =>
        (!/[\ud800-\udfff]/u.test(semanticType) &&
          tags.every((tag) => !/[\ud800-\udfff]/u.test(tag)) &&
          Number.isFinite(Math.fround(salience))) ||
        "Expected Unicode text and finite f32 salience",
    ),
  ),
  { onExcessProperty: "error" },
)

// @aura-source src/graph.rs:L228-L236
// @aura-source src/graph.rs:L296-L304
const graphRecord = Schema.Struct({ ...Spec.GraphRecord.fields, record })
export const decodeGraphRecords = Schema.decodeUnknownSync(Schema.Array(graphRecord), {
  onExcessProperty: "error",
})
// @aura-source src/record.rs:L41-L65
// @aura-source src/maintenance_service.rs:L97-L144
export const decodeDecayRecords = Schema.decodeUnknownSync(
  Schema.Array(Schema.Struct({ ...Spec.DecayRecord.fields, graph: graphRecord })),
  { onExcessProperty: "error" },
)
// @aura-source src/graph.rs:L228-L236
// @aura-source src/graph.rs:L296-L304
export const decodeGraphMutation = Schema.decodeUnknownSync(Spec.GraphMutation, {
  onExcessProperty: "error",
})

// @aura-source src/ngram.rs:L89-L96
// @aura-source src/ngram.rs:L211-L238
export const decodePairRecords = Schema.decodeUnknownSync(Schema.Array(record), {
  onExcessProperty: "error",
})
export const decodeSynonymPairs = Schema.decodeUnknownSync(
  Schema.Array(
    Spec.SynonymPair.check(
      Schema.makeFilter(({ left, right }) => (hasText(left) && hasText(right)) || "Invalid alias"),
    ),
  ),
  { onExcessProperty: "error" },
)

// @aura-source src/aura.rs:L7801-L7835
// @aura-source src/aura.rs:L7919-L7955
// Trusted projection input only. These fields stay outside MemoryRecord.
const metadataText = Schema.String.check(
  Schema.makeFilter((s) => !/[\ud800-\udfff]/u.test(s) || "Malformed structural metadata"),
)
const structuralRecord = Schema.Struct({
  record,
  familyRelation: Schema.optionalKey(metadataText),
  projectId: Schema.optionalKey(metadataText),
})
export type StructuralRecord = typeof structuralRecord.Type
export const decodeStructuralRecords = Schema.decodeUnknownSync(Schema.Array(structuralRecord), {
  onExcessProperty: "error",
})

// @aura-source src/ingress.rs:L40-L70
// @aura-source src/consequence.rs:L22-L25
// @aura-source src/aura.rs:L98-L98
// @aura-source src/aura.rs:L1702-L1708
// An internal record can have reserved tags. Only enforce external write permissions on remember.
const reserved = new Set([
  "consequence-unit",
  "consequence-support",
  "consequence-refute",
  "consequence-inconclusive",
])
export function isConsequenceTag(tag: string) {
  return reserved.has(tag)
}
export function decodeRememberInput(input: unknown) {
  return Effect.flatMap(decodeRecord(input), (record) => {
    const tags = record.tags
    if (!tags) return Effect.succeed(record)
    if (tags.length > 50) return Effect.fail(new InputError({ reason: "Maximum 50 tags allowed" }))
    const field = tags.find(isConsequenceTag)
    if (field !== undefined) {
      return Effect.fail(
        new InputError({
          reason: `tag "${field}" is reserved for captured consequences; use capture_consequence()`,
        }),
      )
    }
    return Effect.succeed(record)
  })
}

// @aura-source src/lexical.rs:L218-L232
export const decodeSearchHits = Schema.decodeUnknownSync(
  Schema.Array(Schema.Struct({ record, score: Schema.Finite })),
  { onExcessProperty: "error" },
)

// @aura-source src/lexical.rs:L109-L134
function validQuery({ namespace, query }: Spec.StructuredQuery) {
  return (hasText(namespace) && hasText(query)) || "Expected nonblank namespace and query"
}
const querySchema = Spec.RecallQuery.check(Schema.makeFilter(validQuery))

// @aura-source src/aura.rs:L3002-L3047
export const decodeStructuredQuery = decoder(
  Spec.StructuredQuery.check(Schema.makeFilter(validQuery)),
  "Expected a namespace, query and limit from 1 to 100",
)
export type RecallQuery = Spec.RecallQuery
const queryError = "Expected a namespace, query, finite at and limit from 1 to 100"
export const decodeQuery = decoder(querySchema, queryError)

// @aura-source src/aura.rs:L3049-L3163
// Report the rejected field from the schema, without a second read of a host getter.
const temporal = Schema.decodeUnknownEffect(querySchema, { onExcessProperty: "error" })
export function decodeTemporalQuery(input: unknown) {
  return Effect.mapError(temporal(input), ({ issue }) => {
    const badTime =
      issue._tag === "Composite" &&
      issue.issues.some((child) => child._tag === "Pointer" && child.path[0] === "at")
    return new InputError({
      reason: badTime ? "timestamp must be a finite Unix timestamp" : queryError,
    })
  })
}

// @aura-source src/context_capsule.rs:L17-L19
export const decodeBudget = decoder(
  Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 32_768 })),
  "Token budget must be an integer from 1 to 32768",
)

// @aura-source src/experience.rs:L596-L629
const parseGeneratedClaim = Schema.decodeUnknownSync(Spec.GeneratedClaimInput, {
  onExcessProperty: "error",
})

export function decodeGeneratedClaim(input: Spec.GeneratedClaimInput) {
  const snapshot = { ...input }
  Object.setPrototypeOf(snapshot, null)
  if ("confidence" in input && !Object.hasOwn(snapshot, "confidence")) {
    throw new TypeError("Expected own confidence")
  }
  return parseGeneratedClaim(snapshot)
}
