import type { Effect } from "effect"
import {
  MemoryId,
  RememberInput,
  Storage,
  StorageError,
  remember as generatedRemember,
} from "./generated/remember"

export { MemoryId, RememberInput, Storage, StorageError }
export { memoryStorage } from "./host"

export const remember: (input: RememberInput) => Effect.Effect<MemoryId, StorageError, Storage> =
  generatedRemember
