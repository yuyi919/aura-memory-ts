import { Effect, Layer } from "effect"
import { Storage, StorageError, type MemoryId, type RememberInput } from "./generated/remember"

export function memoryStorage(records: Map<MemoryId, RememberInput>): Layer.Layer<Storage> {
  return Layer.succeed(Storage, {
    save: (input) =>
      Effect.suspend(() => {
        if (records.has(input.id)) {
          return Effect.fail(new StorageError({ reason: "duplicate id" }))
        }
        records.set(input.id, input)
        return Effect.succeed(input.id)
      }),
  })
}
