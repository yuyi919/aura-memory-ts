import { Effect, Layer } from "effect"
import { expect, test } from "vite-plus/test"
import fixture from "../../../fixtures/golden/phase-1/memory.json" with { type: "json" }
import {
  Algorithm,
  AlgorithmError,
  Bm25Algorithm,
  Bm25Memory,
  contextCapsule,
  createMemory,
  type Hit,
  LexicalAlgorithm,
  MemoryLive,
  type RecallQuery,
  recall,
  remember,
  Storage,
  StorageError,
} from "../src/index.ts"

const query = { namespace: "lab", at: 100, query: "apple", limit: 2 }
const record = { id: "z", namespace: "lab", content: "apple", validFrom: 100, validUntil: 101 }
const first = { record, score: 7 }
const second = { record: { ...record, id: "a" }, score: 7 }

test("the public Effect layer and the default algorithm use Rust BM25", () => {
  const { input, expected } = fixture.ranking
  const program = Effect.gen(function* () {
    for (const item of input.records) yield* remember({ namespace: input.namespace, ...item })
    return yield* recall({ ...query, query: input.query, namespace: input.namespace })
  })
  const hits = Effect.runSync(program.pipe(Effect.provide(MemoryLive)))
  expect(hits.map((hit) => hit.record.id)).toEqual(expected.ids)
  expect(hits.map((hit) => hit.score)).toEqual(expected.scores)
  expect(LexicalAlgorithm).toBe(Bm25Algorithm)
  expect(MemoryLive).toBe(Bm25Memory)
})

test("direct storage search owns top K and ties for both recall and packing", async () => {
  const calls: RecallQuery[] = []
  const backend = Layer.succeed(Storage, {
    save: Effect.succeed,
    search: (request) => {
      calls.push(request)
      return Effect.succeed([first, second])
    },
  })
  const memory = createMemory(Layer.merge(backend, Bm25Algorithm))
  try {
    expect(await memory.remember(record)).toEqual(record)
    await expect(memory.recall({ ...query, at: NaN })).rejects.toMatchObject({ _tag: "InputError" })
    await expect(memory.contextCapsule(query, 0)).rejects.toMatchObject({ _tag: "InputError" })
    expect(calls).toEqual([])
    expect(await memory.recall(query)).toEqual([first, second])
    expect(await memory.contextCapsule(query, 25)).toMatchObject({
      entries: [{ id: "z" }],
      omittedCount: 1,
    })
    expect(calls).toEqual([query, query])
  } finally {
    await memory.close()
  }
})

test("an empty or failed direct search never falls through to read or rank", () => {
  const error = new StorageError({ reason: "query failed" })
  let reads = 0
  let ranks = 0
  const backend = Layer.succeed(Storage, {
    save: Effect.succeed,
    read: () => {
      reads++
      return Effect.succeed([record])
    },
    search: (request) => (request.query === "apple" ? Effect.succeed([]) : Effect.fail(error)),
  })
  const algorithm = Layer.succeed(Algorithm, {
    rank: () => {
      ranks++
      return Effect.succeed([first])
    },
    pack: () => Effect.fail(new AlgorithmError({ reason: "pack failed" })),
  })
  const live = Layer.merge(backend, algorithm)
  const failing = { ...query, query: "deny" }
  expect(Effect.runSync(recall(query).pipe(Effect.provide(live)))).toEqual([])
  expect(Effect.runSync(recall(failing).pipe(Effect.provide(live), Effect.flip))).toBe(error)
  expect(Effect.runSync(contextCapsule(failing, 25).pipe(Effect.provide(live), Effect.flip))).toBe(
    error,
  )
  expect(
    Effect.runSync(contextCapsule(query, 25).pipe(Effect.provide(live), Effect.flip)),
  ).toMatchObject({ _tag: "AlgorithmError", reason: "pack failed" })
  expect([reads, ranks]).toEqual([0, 0])
})

test("invalid direct results cannot cross the storage boundary or reach the capsule", () => {
  const invalid: readonly Hit[][] = [
    [{ ...first, record: { ...record, namespace: "other" } }],
    [{ ...first, record: { ...record, validUntil: 100 } }],
    [{ ...first, record: { ...record, validFrom: 101, validUntil: 102 } }],
    [{ ...first, record: { ...record, validFrom: -Infinity } }],
    [{ ...first, record: { ...record, content: "  " } }],
    [{ ...first, score: NaN }],
    [{ ...first, score: Infinity }],
    [first, first],
    [first, { ...second, score: 8 }],
    [first, second, { record: { ...record, id: "b" }, score: 1 }],
  ]
  for (const hits of invalid) {
    const backend = Layer.succeed(Storage, {
      save: Effect.succeed,
      search: () => Effect.succeed(hits),
    })
    const live = Layer.merge(backend, Bm25Algorithm)
    expect(Effect.runSync(recall(query).pipe(Effect.provide(live), Effect.flip))).toBeInstanceOf(
      StorageError,
    )
    expect(
      Effect.runSync(contextCapsule(query, 25).pipe(Effect.provide(live), Effect.flip)),
    ).toBeInstanceOf(StorageError)
  }
})

test("a storage adapter cannot change the requested partition during lookup", () => {
  const backend = Layer.succeed(Storage, {
    save: Effect.succeed,
    search: (request) => {
      Object.assign(request, { namespace: "other" })
      return Effect.succeed([{ ...first, record: { ...record, namespace: "other" } }])
    },
  })
  const live = Layer.merge(backend, Bm25Algorithm)
  expect(Effect.runSync(recall(query).pipe(Effect.provide(live), Effect.flip))).toBeInstanceOf(
    StorageError,
  )
  expect(
    Effect.runSync(contextCapsule(query, 25).pipe(Effect.provide(live), Effect.flip)),
  ).toBeInstanceOf(StorageError)
  expect(query.namespace).toBe("lab")
})

test("unreadable columns and a changed row count fail as storage errors", () => {
  const unreadable = {
    record,
    get score(): number {
      throw new TypeError("column unavailable")
    },
  }
  function changedLength() {
    let firstRead = true
    return new Proxy([first, second], {
      get(target, key) {
        if (key === "length" && firstRead) {
          firstRead = false
          return 1
        }
        return Reflect.get(target, key)
      },
    })
  }
  for (const page of [changedLength, () => [unreadable]]) {
    const backend = Layer.succeed(Storage, {
      save: Effect.succeed,
      search: () => Effect.succeed(page()),
    })
    const live = Layer.merge(backend, Bm25Algorithm)
    const one = { ...query, limit: 1 }
    expect(Effect.runSync(recall(one).pipe(Effect.provide(live), Effect.flip))).toBeInstanceOf(
      StorageError,
    )
    expect(
      Effect.runSync(contextCapsule(one, 100).pipe(Effect.provide(live), Effect.flip)),
    ).toBeInstanceOf(StorageError)
  }
})

test("a reused BM25 Layer synchronizes reads before scoring, including after a failed snapshot", async () => {
  let rows = [record]
  let unavailable = false
  const store = Layer.succeed(Storage, {
    save: Effect.succeed,
    read: () =>
      unavailable
        ? Effect.fail(new StorageError({ reason: "temporary read failure" }))
        : Effect.sync(() => rows),
  })
  const memory = createMemory(Layer.merge(store, Bm25Algorithm))
  try {
    const baseline = await memory.recall(query)
    expect(baseline).toEqual([{ record, score: 0.28768211603164673 }])
    const replacement = { ...record, content: "pear", validUntil: 102 }
    rows = [replacement, record]
    await expect(memory.recall(query)).rejects.toMatchObject({ _tag: "AlgorithmError" })
    rows = [{ ...replacement, namespace: "other" }, record]
    expect(await memory.recall(query)).toEqual(baseline)
    rows = [replacement]
    unavailable = true
    await expect(memory.recall(query)).rejects.toMatchObject({
      _tag: "StorageError",
      reason: "temporary read failure",
    })
    unavailable = false
    expect(await memory.recall(query)).toEqual([])
    const pear = { ...query, query: "pear", at: 101 }
    expect((await memory.contextCapsule(pear, 25)).entries[0]?.content).toBe("pear")
    expect(await memory.recall({ ...pear, at: 102 })).toEqual([])
    rows = [{ ...record, content: "🌌" }]
    expect(await memory.recall(query)).toEqual([])
    rows = [record]
    expect(await memory.recall(query)).toEqual(baseline)
  } finally {
    await memory.close()
  }
})
