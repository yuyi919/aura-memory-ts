import { Clock, Effect, Layer, Option } from "effect"
import { expect, test } from "vite-plus/test"
import golden from "../../../fixtures/golden/phase-2/trust-pipeline.json" with { type: "json" }
import {
  Algorithm,
  createMemory,
  MultiSignalAlgorithm,
  DefaultNoopLlmLayer,
  InMemoryStorage,
  LLM,
  makeMultiSignalAlgorithm,
  recall,
  remember,
  contextCapsule,
  Storage,
  withEmbeddings,
  type Hit,
  type MultiSignalOptions,
  type FusionMode,
} from "../src/index.ts"
import { EmbeddingIndex } from "../src/embedding.ts"
import scoring from "../../../fixtures/golden/phase-2/trust.json" with { type: "json" }
import { prepareRecall } from "../src/expansion.ts"
import { createMultiSignalSearch } from "../src/multisignal.ts"

const { namespace } = golden
const documents = golden.documents.map((row) => ({ ...row, namespace }))
const nodes = golden.nodes.map((node) => ({ ...node, namespace }))
const request = { query: "beacon", namespace, at: 100, limit: 3 }
const pairs = (list: readonly Hit[]) => list.map(({ record, score }) => [record.id, score])

test("a first-hand item displaces the third copy in each signal, not in the embedding list", () => {
  const options = { nodes, trust: {} }
  const search = createMultiSignalSearch(prepareRecall(options))
  const result = search(documents, request, "equal", undefined, 1_800_000_000)
  for (const signal of [result.sdr, result.bm25, result.ngram, result.tags]) {
    expect(signal.map((h) => h.record.id)).toEqual(["beacon-0", "beacon-1", "beacon-5"])
  }
  expect(result.ranked[0]?.record.id).toBe("beacon-5")
  const index = buildVectors()
  const vector = search(
    documents,
    request,
    "embedding_only",
    (visible) => index.search(visible, [1], 3),
    1_800_000_000,
  )
  expect(vector.ranked.map(({ record }) => record.id).sort()).toEqual([
    "beacon-0",
    "beacon-1",
    "beacon-2",
  ])
})

function buildVectors() {
  const index = new EmbeddingIndex()
  for (const doc of documents) if (doc.content === "beacon") expect(index.add(doc, [1])).toBe(true)
  return index
}

function modeOf(mode: string): FusionMode {
  if (
    mode === "equal" ||
    mode === "family" ||
    mode === "embedding_only" ||
    mode === "bm25_embedding"
  )
    return mode
  throw new Error("invalid fixture mode")
}

test("the trace confirms guarded inputs and the ordinary pipeline determines final Rust scores", async () => {
  const index = buildVectors()
  const model = Layer.succeed(LLM, {
    embed: (text, kind) =>
      Effect.succeed(kind === "query" || text === "beacon" ? Option.some([1]) : Option.none()),
  })
  expect(golden.cases).toHaveLength(21)
  for (const { input, expected } of golden.cases) {
    const { query, limit, vector, expandConnections } = input
    const q = { ...request, query, limit }
    const options = { nodes, trust: {}, expandConnections }
    const mode = modeOf(input.mode)
    const search = createMultiSignalSearch(prepareRecall(options))
    const embedding = vector ? index.search(documents, [1], limit) : []
    const { sdr, bm25, ngram, tags, ranked } = search(
      documents,
      q,
      mode,
      () => embedding,
      1_800_000_000,
    )
    expect(
      {
        sdr: pairs(sdr),
        bm25: pairs(bm25),
        ngram: pairs(ngram),
        tags: pairs(tags),
        embedding: pairs(embedding),
        ranked: pairs(ranked),
      },
      JSON.stringify(input),
    ).toStrictEqual(expected)
    const memory = createMemory(
      vector
        ? withEmbeddings(mode, options).pipe(Layer.provide(Layer.merge(InMemoryStorage, model)))
        : Layer.merge(InMemoryStorage, makeMultiSignalAlgorithm(options)),
    )
    try {
      for (const doc of documents) await memory.remember(doc)
      expect(pairs(await memory.recall(q))).toStrictEqual(expected.ranked)
      const capsule = await memory.contextCapsule(q, 4096)
      expect(capsule.entries.map((e) => e.id)).toStrictEqual(expected.ranked.map(([id]) => id))
    } finally {
      await memory.close()
    }
  }
})

function clockAt(ms: number): Clock.Clock {
  const nanos = BigInt(ms) * 1_000_000n
  return {
    currentTimeMillisUnsafe: () => ms,
    currentTimeMillis: Effect.succeed(ms),
    currentTimeNanosUnsafe: () => nanos,
    currentTimeNanos: Effect.succeed(nanos),
    monotonicTimeNanosUnsafe: () => nanos,
    monotonicTimeNanos: Effect.succeed(nanos),
    sleep: () => Effect.void,
  }
}

test("the Effect clock drives trust while the query controls business visibility", () => {
  const record = {
    id: "recorded",
    namespace,
    content: "x",
    tags: ["route"],
    validFrom: 50,
    validUntil: 102,
  }
  const q = { ...request, query: "route" }
  const provenance = { timestamp: "1970-01-01T00:00:00.999999999999Z" }
  const options = { nodes: [{ ...record, provenance }], trust: {} }
  const plain = Layer.merge(InMemoryStorage, makeMultiSignalAlgorithm(options))
  const llm = withEmbeddings("family", options).pipe(
    Layer.provide(Layer.merge(InMemoryStorage, DefaultNoopLlmLayer)),
  )
  const program = Effect.gen(function* () {
    yield* remember(record)
    for (const name of ["before-hour", "whole-hour", "week"]) {
      const sample = scoring.cases.find((c) => c.name === name)
      if (!sample) throw new Error("missing clock fixture")
      const atClock = Effect.provideService(Clock.Clock, clockAt(sample.input.nowUnix * 1000))
      for (const at of [50, 101]) {
        const hits = yield* recall({ ...q, at }).pipe(atClock)
        expect(pairs(hits)).toStrictEqual([[record.id, sample.expected]])
      }
      expect(yield* recall({ ...q, at: 102 }).pipe(atClock)).toEqual([])
      const capsule = yield* contextCapsule(q, 128).pipe(atClock)
      expect(capsule.entries.map((e) => e.id)).toEqual([record.id])
    }
  })
  return Effect.runPromise(
    Effect.all([program.pipe(Effect.provide(plain)), program.pipe(Effect.provide(llm))]),
  ).then(() => undefined)
})

test("trust comes from a namespace-scoped host snapshot and cannot be set by remember", async () => {
  const sourceAuthority = new Map([["lab", 1]])
  const provenance = { source: "lab", sourceType: "recorded", trustScore: 0.75 }
  const record = { id: "same", namespace, content: "x", tags: ["route"] }
  const foreign = { ...record, namespace: "other" }
  const layer = makeMultiSignalAlgorithm({
    nodes: [
      { ...record, provenance },
      { ...foreign, provenance: { source: "lab", trustScore: 0.25 } },
    ],
    trust: { sourceAuthority },
  })
  provenance.trustScore = 1
  sourceAuthority.set("lab", 0)
  const memory = createMemory(Layer.merge(InMemoryStorage, layer))
  try {
    const forged = { ...record, provenance }
    await expect(memory.remember(forged)).rejects.toMatchObject({
      _tag: "InputError",
    })
    for (const doc of [record, foreign]) await memory.remember(doc)
    for (const [ns, score] of [
      [namespace, 0.75],
      ["other", 0.25],
      [namespace, 0.75],
    ] as const) {
      const hits = await memory.recall({ ...request, query: "route", namespace: ns })
      expect(pairs(hits)).toEqual([[record.id, score]])
      expect(hits[0]?.record).not.toHaveProperty("provenance")
    }
  } finally {
    await memory.close()
  }
})

test("invalid or inactive trust metadata is rejected at assembly", () => {
  const node = { namespace, id: "label" }
  const invalid: MultiSignalOptions[] = [
    { nodes: [{ ...node, provenance: { source: "lab" } }] },
    { trust: {}, nodes: [{ ...node, provenance: { trustScore: NaN } }] },
    { trust: {}, nodes: [{ ...node, provenance: { trustScore: 1.1 } }] },
    { trust: {}, nodes: [{ ...node, provenance: { channel: "\ud800" } }] },
    { trust: { recencyHalfLifeDays: 0 } },
    { trust: { sourceAuthority: new Map([["x", Infinity]]) } },
  ]
  for (const config of invalid) {
    expect(() => makeMultiSignalAlgorithm(config)).toThrow(RangeError)
    expect(() => withEmbeddings("family", config)).toThrow(RangeError)
  }
})

test("pushed scores are final even with source weighting enabled", async () => {
  const page = [{ record: { namespace, id: "beacon-0", content: "x" }, score: 0.123 }]
  const backend = Layer.succeed(Storage, {
    save: Effect.succeed,
    search: () => Effect.succeed(page),
  })
  const memory = createMemory(Layer.merge(backend, makeMultiSignalAlgorithm({ trust: {}, nodes })))
  try {
    expect(await memory.recall(request)).toStrictEqual(page)
  } finally {
    await memory.close()
  }
})

test("non-enumerable source fields cannot silently turn an untrusted record into first-hand", async () => {
  const record = { id: "locked", namespace, content: "x", tags: ["route"] }
  const provenance = { source: "agent-interactive", sourceType: "generated", trustScore: 0.5 }
  Object.defineProperty(provenance, "sourceType", { enumerable: false })
  const algorithm = makeMultiSignalAlgorithm({ nodes: [{ ...record, provenance }], trust: {} })
  const memory = createMemory(Layer.merge(InMemoryStorage, algorithm))
  try {
    await memory.remember(record)
    const hits = await memory.recall({ ...request, query: "route" })
    expect(pairs(hits)).toStrictEqual([["locked", Math.fround(0.4)]])
  } finally {
    await memory.close()
  }
})

test("direct Algorithm calls preserve non-enumerable or inherited query fields when widening", async () => {
  const plain = { ...request, limit: 1 }
  const row = { namespace, id: "one", content: "beacon", tags: ["beacon"] }
  const direct = Effect.gen(function* () {
    const algorithm = yield* Algorithm
    for (const name of ["at", "query", "namespace", "limit"]) {
      const hidden = { ...plain }
      Object.defineProperty(hidden, name, { enumerable: false })
      expect(pairs(yield* algorithm.rank([row], hidden)), name).toStrictEqual([["one", 1]])
    }
  })
  await Effect.runPromise(direct.pipe(Effect.provide(MultiSignalAlgorithm)))
  class Request {
    get namespace() {
      return request.namespace
    }
    get at() {
      return request.at
    }
    get query() {
      return request.query
    }
    get limit() {
      return request.limit
    }
  }
  const guarded = Effect.gen(function* () {
    const algorithm = yield* Algorithm
    const hits = yield* algorithm.rank(documents, new Request())
    expect(pairs(hits)).toStrictEqual(golden.cases[2]?.expected.ranked)
  })
  await Effect.runPromise(
    guarded.pipe(Effect.provide(makeMultiSignalAlgorithm({ nodes, trust: {} }))),
  )
})
