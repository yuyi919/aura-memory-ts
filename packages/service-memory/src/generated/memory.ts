import { Context, Effect, Schema } from "effect";

export const MemoryRecord = Schema.Struct({
  id: Schema.String,
  namespace: Schema.String,
  content: Schema.String,
  validFrom: Schema.optionalKey(Schema.Number.check(Schema.isFinite())),
  validUntil: Schema.optionalKey(Schema.Number.check(Schema.isFinite())),
});
export type MemoryRecord = typeof MemoryRecord.Type;

export const RecallQuery = Schema.Struct({
  namespace: Schema.String,
  query: Schema.String,
  at: Schema.Number.check(Schema.isFinite()),
  limit: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)).check(Schema.isLessThanOrEqualTo(100)),
});
export type RecallQuery = typeof RecallQuery.Type;

export const Hit = Schema.Struct({
  record: MemoryRecord,
  score: Schema.Number,
});
export type Hit = typeof Hit.Type;

export const CapsuleEntry = Schema.Struct({
  id: Schema.String,
  content: Schema.String,
  estimatedTokens: Schema.Int,
  truncated: Schema.Boolean,
});
export type CapsuleEntry = typeof CapsuleEntry.Type;

export const Capsule = Schema.Struct({
  namespace: Schema.String,
  tokenBudget: Schema.Int,
  estimatedTokens: Schema.Int,
  entries: Schema.Array(CapsuleEntry),
  omittedCount: Schema.Int,
});
export type Capsule = typeof Capsule.Type;

export class StorageError extends Schema.TaggedError<StorageError>()("StorageError", {
  reason: Schema.String,
}) {}

export class AlgorithmError extends Schema.TaggedError<AlgorithmError>()("AlgorithmError", {
  reason: Schema.String,
}) {}

export class AuraStorage extends Context.Service<
  AuraStorage,
  {
    readonly save: (arg0: MemoryRecord) => Effect.Effect<MemoryRecord, StorageError>;
    readonly read: (arg0: string) => Effect.Effect<ReadonlyArray<MemoryRecord>, StorageError>;
  }
>()("AuraStorage") {}

export class AuraAlgorithm extends Context.Service<
  AuraAlgorithm,
  {
    readonly rank: (arg0: ReadonlyArray<MemoryRecord>, arg1: RecallQuery) => Effect.Effect<ReadonlyArray<Hit>, AlgorithmError>;
    readonly pack: (arg0: ReadonlyArray<Hit>, arg1: string, arg2: number) => Effect.Effect<Capsule, AlgorithmError>;
  }
>()("AuraAlgorithm") {}

export const remember = (
  record: MemoryRecord,
): Effect.Effect<MemoryRecord, StorageError, AuraStorage> =>
  Effect.gen(function* () {
    const auraStorage = yield* AuraStorage;
    return yield* auraStorage.save(record);
  });

export const recall = (
  request: RecallQuery,
): Effect.Effect<ReadonlyArray<Hit>, StorageError | AlgorithmError, AuraAlgorithm | AuraStorage> =>
  Effect.gen(function* () {
    const auraAlgorithm = yield* AuraAlgorithm;
    const auraStorage = yield* AuraStorage;
    const records = yield* auraStorage.read(request.namespace);
    return yield* auraAlgorithm.rank(records, request);
  });

export const contextCapsule = (
  request: RecallQuery,
  budget: number,
): Effect.Effect<Capsule, StorageError | AlgorithmError, AuraAlgorithm | AuraStorage> =>
  Effect.gen(function* () {
    const auraAlgorithm = yield* AuraAlgorithm;
    const hits = yield* recall(request);
    return yield* auraAlgorithm.pack(hits, request.namespace, budget);
  });
