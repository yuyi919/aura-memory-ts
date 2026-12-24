import { Effect, Layer } from "effect"
import { expect, test } from "vite-plus/test"
import {
  Algorithm,
  AlgorithmError,
  InputError,
  Bm25Algorithm,
  createMemory,
  Storage,
  StorageError,
  contextCapsule,
  recall,
  remember,
} from "../src/index.ts"

const record = { id: "001", namespace: "work", content: "meeting" }
const query = { namespace: "work", query: "meeting", limit: 10, at: 0 }
const offline = Layer.succeed(Storage, {
  save: () => Effect.fail(new StorageError({ reason: "write failed" })),
  read: () => Effect.fail(new StorageError({ reason: "read failed" })),
})
const broken = Layer.succeed(Algorithm, {
  rank: () => Effect.fail(new AlgorithmError({ reason: "rank failed" })),
  pack: () => Effect.fail(new AlgorithmError({ reason: "pack failed" })),
})

test("storage failures survive Forma orchestration and stop subsequent work", () => {
  const live = Layer.merge(offline, broken)
  const saved = Effect.runSync(remember(record).pipe(Effect.provide(offline), Effect.flip))
  expect(saved).toMatchObject({ _tag: "StorageError", reason: "write failed" })
  for (const failed of [
    Effect.runSync(recall(query).pipe(Effect.provide(live), Effect.flip)),
    Effect.runSync(contextCapsule(query, 30).pipe(Effect.provide(live), Effect.flip)),
  ]) {
    expect(failed).toMatchObject({ _tag: "StorageError", reason: "read failed" })
  }
})

test("rank and pack failures stay distinct from empty results", () => {
  const storage = Layer.succeed(Storage, {
    save: Effect.succeed,
    read: () => Effect.succeed([record]),
  })
  for (const [algorithm, reason] of [
    [broken, "rank failed"],
    [
      Layer.succeed(Algorithm, {
        rank: () => Effect.succeed([{ record, score: 1 }]),
        pack: () => Effect.fail(new AlgorithmError({ reason: "pack failed" })),
      }),
      "pack failed",
    ],
  ] as const) {
    const live = Layer.merge(storage, algorithm)
    const error = Effect.runSync(contextCapsule(query, 30).pipe(Effect.provide(live), Effect.flip))
    expect(error).toMatchObject({ _tag: "AlgorithmError", reason })
  }
})

test("invalid requests fail before reading or mutating storage", () => {
  const live = Layer.merge(offline, broken)
  expect(
    Effect.runSync(remember({ ...record, id: "" }).pipe(Effect.provide(offline), Effect.flip)),
  ).toBeInstanceOf(InputError)
  expect(
    Effect.runSync(recall({ ...query, at: NaN }).pipe(Effect.provide(live), Effect.flip)),
  ).toBeInstanceOf(InputError)
  expect(
    Effect.runSync(contextCapsule(query, 0).pipe(Effect.provide(live), Effect.flip)),
  ).toBeInstanceOf(InputError)
})

test("a replacement storage layer cannot introduce out-of-scope or expired hits", async () => {
  const storage = Layer.succeed(Storage, {
    save: Effect.succeed,
    read: () =>
      Effect.succeed([
        { ...record, validUntil: NaN },
        { ...record, id: "old", validUntil: 0 },
        { ...record, namespace: "private" },
      ]),
  })
  const client = createMemory(Layer.merge(storage, Bm25Algorithm))
  try {
    expect(await client.recall(query)).toEqual([])
    expect((await client.contextCapsule(query, 50)).entries).toEqual([])
  } finally {
    await client.close()
  }
})

test("replacement storage cannot count the same visible record ID twice", async () => {
  const storage = Layer.succeed(Storage, {
    save: Effect.succeed,
    read: () => Effect.succeed([record, { ...record, content: "meeting again" }]),
  })
  const client = createMemory(Layer.merge(storage, Bm25Algorithm))
  try {
    await expect(client.recall(query)).rejects.toMatchObject({ _tag: "AlgorithmError" })
    await expect(client.contextCapsule(query, 50)).rejects.toMatchObject({ _tag: "AlgorithmError" })
  } finally {
    await client.close()
  }
})
