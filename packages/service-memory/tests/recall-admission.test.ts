import { Clock, Effect, Layer, Option } from "effect"
import { expect, test } from "vite-plus/test"
import {
  Algorithm,
  DefaultNoopLlmLayer,
  InMemoryStorage,
  LLM,
  Storage,
  makeMultiSignalAlgorithm,
  makeTemporalMemory,
  withEmbeddings,
  remember,
  recall,
  recallAt,
  recallAsOf,
  recallProvenanceRanked,
  contextCapsule,
  memoryActivity,
  resolveBelief,
  type MemoryRecord,
  type RecallQuery,
} from "../src/index.ts"
import { clockAt } from "./clock.ts"
import phaseTwo from "../../../fixtures/golden/phase-2/multisignal.json" with { type: "json" }
import benchmark from "../../../fixtures/evaluation/lexical-quality.json" with { type: "json" }

const currentScope = { namespace: "lab", at: 500 }
const currentQuery = { ...currentScope, query: "lunar", limit: 1 }
const admissionClock = Effect.provideService(Clock.Clock, clockAt(500_000))
function examples() {
  const { namespace } = currentScope
  const records = [
    {
      id: "a",
      namespace,
      content: "lunar",
      tags: ["x", "y"],
      pinned: true,
      validFrom: 500,
      validUntil: 600,
    },
    { id: "b", namespace, content: "lunar orbit" },
    { id: "c", namespace, content: "lunar orbit station" },
    { id: "d", namespace, content: "lunar orbit station log" },
  ]
  const belief = resolveBelief({
    group: {
      ...currentScope,
      beliefId: "site",
      evidence: ["a", "b"].map((id, i) => ({
        namespace,
        id,
        createdAt: 1,
        confidence: i === 0 ? 0.2 : 0.9,
        supportMass: 1,
        conflictMass: 0,
      })),
    },
    opposingIds: ["a"],
    contradictions: [],
    previous: null,
  })
  expect(belief.state).toBe("resolved")
  expect(belief.hypotheses.find((h) => h.id === belief.winnerId)?.prototypeRecordIds).toStrictEqual(
    ["b"],
  )
  return { records, rerank: { ...currentScope, records, beliefs: [belief] } }
}

test("Every disabled layer leaves the original Phase 2 raw RRF page intact", async () => {
  const { namespace, limit, pool } = phaseTwo
  let cases = 0
  for (const [rows, queries, k] of [
    [benchmark.documents, phaseTwo.cases, limit],
    [phaseTwo.edgeDocuments, phaseTwo.edgeCases, limit],
    [pool.documents, [pool.forward], pool.limit],
    [pool.documents.toReversed(), [pool.reverse], pool.limit],
  ] as const) {
    const records = rows.map(({ id, content }) => ({ namespace, id, content }))
    const run = Effect.gen(function* () {
      const algorithm = yield* Algorithm
      for (const { input, expected } of queries) {
        const results = yield* algorithm.rank(records, {
          namespace,
          at: 500,
          limit: k,
          query: input.query,
        })
        expect(results.map(({ record, score }) => ({ id: record.id, score }))).toStrictEqual(
          expected.fused,
        )
      }
    })
    for (const opt of [undefined, {}, { rerank: { ...currentScope, records } }]) {
      await Effect.runPromise(run.pipe(Effect.provide(makeMultiSignalAlgorithm(opt))))
    }
    cases += queries.length
  }
  expect(cases).toBe(27)
})

test("Capture the configuration once, including off-page records and membership", async () => {
  const { records, rerank } = examples()
  const saved = records.map((r) => ({ ...r, ...(r.tags ? { tags: [...r.tags] } : {}) }))
  const algorithm = makeMultiSignalAlgorithm({ rerank })
  records[0]?.tags?.reverse()
  records.splice(0, 1)
  rerank.beliefs.pop()
  await Effect.runPromise(
    Effect.gen(function* () {
      const ranker = yield* Algorithm
      expect((yield* ranker.rank(saved, currentQuery)).map((h) => h.record.id)).toStrictEqual(["b"])
    }).pipe(Effect.provide(algorithm)),
  )
})

test("A standing snapshot requires the complete matching visible scope, even beyond the page", async () => {
  const { records, rerank } = examples()
  const invalid: readonly (readonly MemoryRecord[])[] = [
    records.slice(0, -1),
    [...records, { namespace: "lab", id: "extra", content: "🌌" }],
    [...records, ...records.slice(0, 1)],
    ...[
      { content: "changed" },
      { pinned: false },
      { validUntil: 601 },
      { validFrom: 499 },
      { tags: ["y", "x"] },
    ].map((change) => records.map((r) => (r.id === "a" ? { ...r, ...change } : r))),
    records.map((r) => (r.id === "d" ? { ...r, content: "no match" } : r)),
  ]
  await Effect.runPromise(
    Effect.gen(function* () {
      const ranker = yield* Algorithm
      for (const rows of invalid)
        expect((yield* Effect.flip(ranker.rank(rows, currentQuery)))._tag).toBe("AlgorithmError")
      for (const at of [499.999, 600])
        expect((yield* Effect.flip(ranker.rank(records, { ...currentQuery, at })))._tag).toBe(
          "AlgorithmError",
        )
      const extra = [...records, { id: "e", namespace: "lab", content: "lunar", validFrom: 601 }]
      expect(
        (yield* ranker.rank(extra, { ...currentQuery, at: 599.999 })).map((h) => h.record.id),
      ).toStrictEqual(["b"])
      const remote = records.map((row) => ({ ...row, namespace: "out" }))
      expect(
        (yield* ranker.rank(remote, { ...currentQuery, namespace: "out" })).map((h) => h.record.id),
      ).toStrictEqual(["a"])
    }).pipe(Effect.provide(makeMultiSignalAlgorithm({ rerank }))),
  )
})

test("The enabled route reads query fields once and rejects inherited configuration and accessors", async () => {
  const { records, rerank } = examples()
  const counts = [0, 0, 0, 0]
  const request = {
    get namespace() {
      counts[0] = (counts[0] ?? 0) + 1
      return "lab"
    },
    get query() {
      counts[1] = (counts[1] ?? 0) + 1
      return "lunar"
    },
    get limit() {
      counts[2] = (counts[2] ?? 0) + 1
      return 1
    },
    get at() {
      counts[3] = (counts[3] ?? 0) + 1
      return 500
    },
  }
  let calls = 0
  const unsafe = {
    get rerank() {
      calls++
      return rerank
    },
  }
  expect(() => makeMultiSignalAlgorithm(unsafe)).toThrow()
  expect(() => withEmbeddings("equal", unsafe)).toThrow()
  expect(() => makeTemporalMemory(unsafe)).toThrow()
  expect(() => makeMultiSignalAlgorithm(Object.create({ rerank }))).toThrow()
  await Effect.runPromise(
    Effect.gen(function* () {
      const ranker = yield* Algorithm
      expect((yield* ranker.rank(records, request)).map((h) => h.record.id)).toStrictEqual(["b"])
      expect(counts).toStrictEqual([1, 1, 1, 1])
      const bad = records.map((r) =>
        r.id === "b"
          ? {
              ...r,
              get content() {
                calls++
                return r.content
              },
            }
          : r,
      )
      expect((yield* Effect.flip(ranker.rank(bad, currentQuery)))._tag).toBe("AlgorithmError")
    }).pipe(Effect.provide(makeMultiSignalAlgorithm({ rerank }))),
  )
  expect(calls).toBe(0)
})

test("A direct backend still owns the whole page and never invokes embeddings", async () => {
  const { rerank } = examples()
  let reads = 0,
    queries = 0
  const page = [{ record: { namespace: "lab", content: "direct", id: "a" }, score: 0.5 }]
  const base = Layer.succeed(Storage, {
    save: (record) => Effect.succeed(record),
    read: () => {
      reads++
      return Effect.succeed([])
    },
    search: (request) => {
      queries++
      expect(request.limit).toBe(1)
      return Effect.succeed(page)
    },
  })
  const provider = Layer.succeed(LLM, {
    embed: () => {
      reads++
      return Effect.succeed(Option.none())
    },
  })
  const services = withEmbeddings("equal", { rerank }).pipe(
    Layer.provide(Layer.merge(base, provider)),
  )
  await Effect.runPromise(
    Effect.gen(function* () {
      expect(yield* recall(currentQuery)).toStrictEqual(page)
      expect((yield* contextCapsule(currentQuery, 90)).entries[0]?.content).toBe("direct")
    }).pipe(Effect.provide(services)),
  )
  expect([reads, queries]).toStrictEqual([0, 2])
})

test("Embedding-only widens once and snapshots versions before an asynchronous provider", async () => {
  const { records, rerank } = examples()
  const original = records.map((r) => ({ ...r }))
  const request: RecallQuery = { ...currentQuery, query: "probe" }
  let calls = 0
  const model = Layer.succeed(LLM, {
    embed: (text, kind) =>
      Effect.promise(async () => {
        if (kind === "query") {
          calls++
          await Promise.resolve()
          Object.assign(request, { limit: 4, namespace: "out", query: "changed", at: 700 })
          if (records[1]) records[1].content = "new content"
          return Option.some([1, 0])
        }
        return Option.some(
          text === "lunar" ? [1, 0] : text === "lunar orbit" ? [0.8, 0.6] : [0.2, 1],
        )
      }),
  })
  const layer = withEmbeddings("embedding_only", { rerank }).pipe(
    Layer.provide(Layer.merge(InMemoryStorage, model)),
  )
  await Effect.runPromise(
    Effect.gen(function* () {
      const algorithm = yield* Algorithm
      for (const row of original) yield* remember(row)
      const hits = yield* algorithm.rank(records, request)
      expect(hits.map((h) => h.record.content)).toStrictEqual(["lunar orbit"])
      expect((yield* Effect.flip(algorithm.rank(records, currentQuery)))._tag).toBe(
        "AlgorithmError",
      )
      expect(calls).toBe(1)
    }).pipe(Effect.provide(layer)),
  )
})

test("Historical APIs preserve their own raw page and activation semantics", async () => {
  const { records, rerank } = examples()
  const layer = makeTemporalMemory({
    rerank,
    expandConnections: false,
    trust: { recencyBoostMax: 0 },
  }).pipe(Layer.provide(DefaultNoopLlmLayer))
  await Effect.runPromise(
    Effect.gen(function* () {
      for (const row of records) yield* remember(row)
      const current = yield* recall(currentQuery)
      expect(current.map((h) => h.record.id)).toStrictEqual(["b"])
      const past = yield* recallAsOf(currentQuery)
      expect(past.map((h) => h.record.id)).toStrictEqual(["a"])
      expect(Option.getOrThrow(yield* memoryActivity("lab", "a")).activationCount).toBe(0)
      expect((yield* recallAt(currentQuery)).map((h) => h.record.id)).toStrictEqual(["a"])
      expect(Option.getOrThrow(yield* memoryActivity("lab", "a")).activationCount).toBe(1)
      expect(Option.getOrThrow(yield* memoryActivity("lab", "b")).activationCount).toBe(0)
    }).pipe(Effect.provide(layer), admissionClock),
  )
})

test("Structured stale evidence fails before any activation and leaves historical reads available", async () => {
  const { records, rerank } = examples()
  const layer = makeTemporalMemory({ rerank }).pipe(Layer.provide(DefaultNoopLlmLayer))
  await Effect.runPromise(
    Effect.gen(function* () {
      for (const row of records.slice(0, 3)) yield* remember(row)
      const result = yield* Effect.flip(
        recallProvenanceRanked({ namespace: "lab", query: "lunar", limit: 2 }),
      )
      expect(result._tag).toBe("AlgorithmError")
      expect(Option.getOrThrow(yield* memoryActivity("lab", "a")).activationCount).toBe(0)
      expect(yield* recallAsOf(currentQuery)).toHaveLength(1)
    }).pipe(Effect.provide(layer), admissionClock),
  )
})
