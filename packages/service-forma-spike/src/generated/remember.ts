import { Context, Effect, Schema } from "effect";

export const MemoryId = Schema.String.pipe(Schema.brand("MemoryId"));
export type MemoryId = typeof MemoryId.Type;

export const RememberInput = Schema.Struct({
  id: MemoryId,
  note: Schema.optionalKey(Schema.String),
});
export type RememberInput = typeof RememberInput.Type;

export class StorageError extends Schema.TaggedError<StorageError>()("StorageError", {
  reason: Schema.String,
}) {}

export class Storage extends Context.Service<
  Storage,
  {
    readonly save: (arg0: RememberInput) => Effect.Effect<MemoryId, StorageError>;
  }
>()("Storage") {}

export const remember = (input: RememberInput): Effect.Effect<MemoryId, StorageError, Storage> =>
  Effect.gen(function* () {
    const storage = yield* Storage;
    return yield* storage.save(input);
  });
