// @aura-aligned src/embedding.rs
import hook from "../../../fixtures/golden/phase-2/embedding-hook.json" with { type: "json" }
import { Cause, Effect, Exit, Layer, Option } from "effect"
import { expect, test } from "vite-plus/test"
import golden from "../../../fixtures/golden/phase-2/fusion.json" with { type: "json" }
import {
  createMemory,
  DefaultNoopLlmLayer,
  EmbeddingError,
  InMemoryStorage,
  LLM,
  MultiSignalMemory,
  Storage,
  withEmbeddings,
  recall,
  remember,
  type FusionMode,
  type MemoryRecord,
} from "../src/index.ts"

const { namespace, limit } = golden
const row = { id: "a", namespace, content: "alpha" }
const request = { namespace, query: "🪐", at: 100, limit }
const modes: readonly FusionMode[] = ["equal", "embedding_only", "family", "bm25_embedding"]
const layer = (
  embed: typeof LLM.Service.embed,
  mode: FusionMode = "equal",
  store: Layer.Layer<Storage> = InMemoryStorage,
) => withEmbeddings(mode).pipe(Layer.provide(Layer.merge(store, Layer.succeed(LLM, { embed }))))

test("public Layer chooses document/query representations and replays all four Rust modes", async () => {
  const documents = new Map(golden.documents.map((r) => [r.content, r.vector]))
  const queries = new Map(golden.cases.map(({ input }) => [input.query, input.vector]))
  for (const [position, mode] of modes.entries()) {
    const memory = createMemory(
      layer((text, kind) => {
        const vector = (kind === "document" ? documents : queries).get(text)
        return Effect.succeed(vector ? Option.some(vector) : Option.none())
      }, mode),
    )
    try {
      for (const { id, content, tags } of golden.documents) {
        await memory.remember({ id, content, namespace, ...(tags ? { tags } : {}) })
      }
      for (const { input, expected } of golden.cases) {
        const q = { ...request, query: input.query }
        const wanted = expected.modes[position]
        expect(wanted?.mode).toBe(mode)
        const actual = (await memory.recall(q)).map((h) => [h.record.id, h.score])
        expect(actual, input.id).toStrictEqual(wanted?.fused)
        const entries = (await memory.contextCapsule(q, 512)).entries
        expect(entries.map((e) => e.id)).toStrictEqual(wanted?.fused.map(([id]) => id))
      }
    } finally {
      await memory.close()
    }
  }
})

test("the no-op provider preserves lexical fusion even in embedding_only mode", async () => {
  const offline = createMemory(
    withEmbeddings("embedding_only").pipe(
      Layer.provide(Layer.merge(InMemoryStorage, DefaultNoopLlmLayer)),
    ),
  )
  const reference = createMemory(MultiSignalMemory)
  try {
    for (const record of [row, { ...row, id: "b", content: "beta", tags: ["alpha"] }]) {
      await offline.remember(record)
      await reference.remember(record)
    }
    for (const query of ["alpha", "beta", "🪐"]) {
      const q = { ...request, query }
      expect(await offline.recall(q)).toStrictEqual(await reference.recall(q))
    }
  } finally {
    await offline.close()
    await reference.close()
  }
})

test("only successful writes become candidates, and scalar IDs, visibility and clients stay isolated", async () => {
  const calls: string[] = []
  const shared = [1, 0]
  const live = layer((text, kind) => {
    calls.push(kind + "/" + text)
    return Effect.succeed(Option.some(text === "beta" ? [0, 1] : shared))
  }, "embedding_only")
  const memory = createMemory(live)
  const independent = createMemory(live)
  try {
    await memory.remember({ ...row, validFrom: 100, validUntil: 101 })
    shared[0] = 0
    shared[1] = 1
    await expect(memory.remember({ ...row, content: "wrong" })).rejects.toMatchObject({
      _tag: "StorageError",
    })
    await memory.remember({ ...row, namespace: "foreign", content: "beta" })
    expect(await memory.recall({ ...request, at: 99 })).toEqual([])
    expect(await memory.recall({ ...request, at: 101 })).toEqual([])
    expect(await independent.recall(request)).toEqual([])
    expect(calls).toEqual(["document/alpha", "document/beta"])
    expect(await memory.recall(request)).toEqual([])
    expect((await memory.recall({ ...request, namespace: "foreign" }))[0]?.record.content).toBe(
      "beta",
    )
    shared[0] = 1
    shared[1] = 0
    expect((await memory.recall(request))[0]?.record.content).toBe("alpha")
    expect(calls.slice(2)).toEqual(["query/🪐", "query/🪐", "query/🪐"])
  } finally {
    await memory.close()
    await independent.close()
  }
})

test("a missing, malformed or failed optional signal never turns a committed write into a retry", async () => {
  const store = createMemory(
    layer((text, kind) => {
      if (kind === "query" || text === "failed")
        return Effect.fail(new EmbeddingError({ reason: "offline" }))
      if (text === "broken") throw new Error("provider threw")
      if (text === "nan") return Effect.succeed(Option.some([NaN]))
      if (text === "missing") return Effect.succeed(Option.none())
      return Effect.succeed(Option.some([1]))
    }, "embedding_only"),
  )
  try {
    for (const content of ["failed", "broken", "nan", "missing", "alpha"]) {
      const record = { ...row, id: content, content }
      expect(await store.remember(record)).toStrictEqual(record)
      expect((await store.recall({ ...request, query: content }))[0]?.record).toStrictEqual(record)
    }
    expect(await store.recall(request)).toEqual([])
  } finally {
    await store.close()
  }
})

test("a direct search receives priority and sends no text to the provider", async () => {
  let calls = 0
  const hit = { record: row, score: 42 }
  const direct = Layer.succeed(Storage, {
    save: Effect.succeed,
    search: () => Effect.succeed([hit]),
  })
  const memory = createMemory(
    layer(
      () => {
        calls++
        return Effect.succeed(Option.some([1]))
      },
      "family",
      direct,
    ),
  )
  try {
    await memory.remember(row)
    expect(await memory.recall(request)).toEqual([hit])
    expect((await memory.contextCapsule(request, 50)).entries[0]?.id).toBe(row.id)
    expect(calls).toBe(0)
  } finally {
    await memory.close()
  }
})

test("a provider interruption stays an interruption", async () => {
  const live = layer((_text, kind) =>
    kind === "document" ? Effect.succeed(Option.some([1])) : Effect.interrupt,
  )
  const result = await Effect.runPromiseExit(
    Effect.gen(function* () {
      yield* remember(row)
      return yield* recall(request)
    }).pipe(Effect.provide(live)),
  )
  expect(Exit.isFailure(result) && Cause.hasInterrupts(result.cause)).toBe(true)
})

test("a replaced record cannot inherit an old embedding after an asynchronous query", async () => {
  let records: MemoryRecord[] = []
  const storage = Layer.succeed(Storage, {
    save: (record) =>
      Effect.sync(() => {
        records = [record]
        return record
      }),
    read: () => Effect.sync(() => records),
  })
  let queries = 0
  const memory = createMemory(
    layer(
      (_text, kind) =>
        Effect.promise(async () => {
          await Promise.resolve()
          if (kind === "query") {
            queries++
            records[0] = { ...row, content: "changed" }
          }
          return Option.some([1])
        }),
      "embedding_only",
      storage,
    ),
  )
  try {
    await memory.remember(row)
    expect(await memory.recall(request)).toEqual([])
    expect(await memory.recall(request)).toEqual([])
    expect(queries).toBe(1)
  } finally {
    await memory.close()
  }
})

test("real Aura callback traces, committed writes and business-time hit contents replay exactly", async () => {
  expect(hook.cases).toHaveLength(8)
  for (const { name, input, expected } of hook.cases) {
    const calls: string[][] = []
    const model = input.enabled
      ? Layer.succeed(LLM, {
          embed: (text, kind) => {
            calls.push([kind, text])
            const values =
              kind === "document"
                ? input.documents.find((d) => d.content === text)?.vector
                : input.vector
            return Effect.succeed(values ? Option.some(values) : Option.none())
          },
        })
      : DefaultNoopLlmLayer
    const memory = createMemory(
      withEmbeddings().pipe(Layer.provide(Layer.merge(InMemoryStorage, model))),
    )
    try {
      const saved: string[] = []
      for (const { content } of input.documents) {
        saved.push((await memory.remember({ id: content, namespace, content })).content)
      }
      const results = await memory.recall({ ...request, query: input.query, limit: 2 })
      const contents = results.map((h) => h.record.content)
      expect({ saved, calls, contents }, name).toStrictEqual(expected)
    } finally {
      await memory.close()
    }
  }
})

function gate() {
  let release: () => void = () => undefined
  const wait = new Promise<void>((resolve) => {
    release = resolve
  })
  return { wait, release }
}

test("a slow older completion cannot replace a newer document vector, even when the host reuses a row", async () => {
  for (const reuse of [false, true]) {
    const entered = gate()
    const pending = gate()
    let current: MemoryRecord = { ...row }
    const store = Layer.succeed(Storage, {
      save: (record) =>
        Effect.sync(() => {
          current = reuse ? Object.assign(current, record) : record
          return current
        }),
      read: () => Effect.sync(() => [current]),
    })
    const memory = createMemory(
      layer(
        (text) =>
          Effect.promise(async () => {
            if (text === "alpha") {
              entered.release()
              await pending.wait
            }
            return Option.some(text === "beta" || text === request.query ? [0, 1] : [1, 0])
          }),
        "embedding_only",
        store,
      ),
    )
    const original = { ...row, tags: ["old"] }
    const replacement = { ...row, content: "beta", tags: ["new"] }
    try {
      const first = memory.remember(original)
      await entered.wait
      await memory.remember(replacement)
      const before = await memory.recall(request)
      expect(before).toStrictEqual([{ record: replacement, score: 1 }])
      pending.release()
      expect(await first).toStrictEqual(original)
      expect(await memory.recall(request)).toStrictEqual(before)
      expect(await memory.recall({ ...request, query: "🌐" })).toEqual([])
    } finally {
      pending.release()
      await memory.close()
    }
  }
})

test("a saved row and its tag array keep their original identity while the document callback runs", async () => {
  const saved = { ...row, tags: ["local"] }
  const store = Layer.succeed(Storage, {
    save: () => Effect.succeed(saved),
    read: () => Effect.succeed([saved]),
  })
  let queries = 0
  const memory = createMemory(
    layer(
      (_text, kind) =>
        Effect.sync(() => {
          if (kind === "document") {
            saved.namespace = "foreign"
            saved.content = "elsewhere"
            saved.tags[0] = "changed"
          } else queries++
          return Option.some([1])
        }),
      "embedding_only",
      store,
    ),
  )
  try {
    const original = { ...row, tags: ["local"] }
    expect(await memory.remember(original)).toStrictEqual(original)
    expect(await memory.recall({ ...request, namespace: "foreign" })).toEqual([])
    expect(queries).toBe(0)
  } finally {
    await memory.close()
  }
})

test("a vector with an inherited entry cannot get through the provider boundary", async () => {
  const sparse = [1]
  sparse.length = 2
  Object.setPrototypeOf(sparse, [1, 0])
  for (const kind of ["document", "query"]) {
    const memory = createMemory(
      layer((_text, k) => Effect.succeed(Option.some(kind === k ? sparse : [1, 0]))),
    )
    try {
      await memory.remember(row)
      expect(await memory.recall(request)).toEqual([])
    } finally {
      await memory.close()
    }
  }
})
