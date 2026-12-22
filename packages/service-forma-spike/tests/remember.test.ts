import { Effect, Schema } from "effect"
import { expect, test } from "vite-plus/test"
import { memoryStorage, remember, RememberInput, StorageError } from "../src/index"

test("remember saves once and propagates a typed StorageError on duplicate id", () => {
  const decode = Schema.decodeUnknownSync(RememberInput)
  const first = decode({ id: "m-1" })
  const duplicate = decode({ id: "m-1", note: "replacement" })
  expect(() => decode({ id: "m-2", note: null })).toThrow()
  const records = new Map<RememberInput["id"], RememberInput>()
  const storage = memoryStorage(records)
  const save = (input: RememberInput) => remember(input).pipe(Effect.provide(storage))

  expect(Effect.runSync(save(first))).toBe("m-1")
  expect(records.get(first.id)).toEqual(first)
  const error = Effect.runSync(Effect.flip(save(duplicate)))
  expect(error).toBeInstanceOf(StorageError)
  expect(error).toMatchObject({ _tag: "StorageError", reason: "duplicate id" })
  expect(records.get(first.id)).toEqual(first)
})
