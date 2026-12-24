import { Effect, Layer, Option } from "effect"
import { expect, test } from "vite-plus/test"
import golden from "../../../fixtures/golden/phase-2/expansion.json" with { type: "json" }
import { fuseSignals } from "../src/fusion.ts"
import {
  createMemory,
  InMemoryStorage,
  LLM,
  MultiSignalMemory,
  Storage,
  makeMultiSignalAlgorithm,
  withEmbeddings,
  type Hit,
  type MultiSignalOptions,
  type RecallNode,
} from "../src/index.ts"

import { prepareRecall } from "../src/expansion.ts"
import { createMultiSignalSearch } from "../src/multisignal.ts"

const { namespace } = golden
const request = { namespace, at: 100, query: "🛰", limit: 6 }
const row = (id: string) => ({ id, namespace, content: "x" })
const pairs = (hits: readonly Hit[]) => hits.map(({ record, score }) => [record.id, score])

test("weak hits consume their original rank but do not take one of the top K slots", () => {
  const hit = (id: string) => ({ record: row(id), score: 1 })
  const input = {
    sdr: [hit("weak"), hit("next")],
    bm25: [hit("weak"), hit("last")],
    ngram: [],
    tags: [],
  }
  const result = fuseSignals(input, [], "equal", 2, (r) => r.id !== "weak")
  const second = Math.fround(Math.fround(1 / 62) / Math.fround(2 / 61))
  expect(pairs(result.fused)).toStrictEqual([
    ["last", second],
    ["next", second],
  ])
})

const nodes = golden.nodes.map((node) => ({ ...node, namespace }))
const documents = golden.documents.map((doc) => ({ ...doc, namespace }))

test("replay Rust RRF filtering, both expansions and unit-trust strength ranking through Layer", async () => {
  expect(golden.cases).toHaveLength(16)
  for (const { name, input, expected } of golden.cases) {
    const { query, limit, ...config } = input
    const options = { ...config, nodes }
    const q = { ...request, query, limit }
    const engine = createMultiSignalSearch(prepareRecall(options))
    const { fused, graph, causal, ranked } = engine(documents, q)
    expect(
      { fused: pairs(fused), graph: pairs(graph), causal: pairs(causal), ranked: pairs(ranked) },
      name,
    ).toStrictEqual(expected)
    const memory = createMemory(Layer.merge(InMemoryStorage, makeMultiSignalAlgorithm(options)))
    try {
      for (const document of documents) await memory.remember(document)
      expect(pairs(await memory.recall(q)), name).toStrictEqual(expected.ranked)
      const capsule = await memory.contextCapsule(q, 512)
      expect(
        capsule.entries.map((e) => e.id),
        name,
      ).toStrictEqual(expected.ranked.map(([id]) => id))
    } finally {
      await memory.close()
    }
  }
})

test("only visible records from the same namespace can bridge graph or causal hops", async () => {
  const edges = [{ id: "bridge", weight: 1 }]
  const root = { id: "root", namespace, connections: edges, causedById: "bridge" }
  const options = {
    nodes: [
      root,
      { id: "bridge", namespace, connections: [{ id: "deep", weight: 1 }], causedById: "other" },
      { id: "root", namespace: "foreign", causedById: "other" },
    ],
    expandConnections: true,
  }
  const layer = makeMultiSignalAlgorithm(options)
  // Reuse and mutate the original after assembly, before either client acquires the layer.
  edges[0] = { id: "other", weight: 0 }
  root.causedById = "other"
  options.expandConnections = false
  options.nodes.length = 0
  const scoped = createMemory(Layer.merge(InMemoryStorage, layer))
  const baseline = createMemory(MultiSignalMemory)
  const repeated = createMemory(Layer.merge(InMemoryStorage, layer))
  try {
    const direct = { ...row("root"), tags: [request.query] }
    for (const client of [scoped, baseline, repeated]) await client.remember(direct)
    for (const client of [scoped, baseline]) {
      await client.remember({ ...row("bridge"), validFrom: 100, validUntil: 101 })
      await client.remember(row("deep"))
      await client.remember(row("other"))
      for (const record of [direct, row("bridge"), row("other")]) {
        await client.remember({ ...record, namespace: "foreign" })
      }
    }
    const ids = async (at: number, ns = namespace) =>
      (await scoped.recall({ ...request, at, namespace: ns })).map((h) => h.record.id)
    expect(await ids(99)).toEqual(["root"])
    expect(await ids(100)).toEqual(["root", "bridge", "other", "deep"])
    expect(await ids(101)).toEqual(["root"])
    expect(await ids(100, "foreign")).toEqual(["root", "other"])
    expect(await ids(100)).toEqual(["root", "bridge", "other", "deep"])
    for (const client of [baseline, repeated]) {
      expect(pairs(await client.recall(request))).toEqual([["root", 1]])
    }
    const forbidden = { ...row("extra"), connections: edges }
    await expect(scoped.remember(forbidden)).rejects.toMatchObject({ _tag: "InputError" })
  } finally {
    await Promise.all([scoped.close(), baseline.close(), repeated.close()])
  }
})

test("vector-only seeds expand before truncation and retain their own strength", async () => {
  const options = {
    expandConnections: true,
    nodes: [
      {
        namespace,
        id: "source",
        strength: 0.25,
        connections: [{ id: "graph", weight: 1 }],
        causedById: "cause",
      },
    ],
  }
  const provider = Layer.succeed(LLM, {
    embed: (text, kind) =>
      Effect.succeed(kind === "query" || text === "starter" ? Option.some([1]) : Option.none()),
  })
  const memory = createMemory(
    withEmbeddings("embedding_only", options).pipe(
      Layer.provide(Layer.merge(InMemoryStorage, provider)),
    ),
  )
  try {
    await memory.remember({ ...row("source"), content: "starter" })
    await memory.remember(row("graph"))
    await memory.remember(row("cause"))
    expect(pairs(await memory.recall(request))).toEqual([
      ["cause", Math.fround(0.8)],
      ["graph", Math.fround(0.6)],
      ["source", 0.25],
    ])
    const capsule = await memory.contextCapsule({ ...request, limit: 1 }, 512)
    expect(capsule.entries.map((e) => e.id)).toEqual(["cause"])
  } finally {
    await memory.close()
  }
})

test("configured graph never expands or suppresses a pushed page", async () => {
  const options = {
    minStrength: 1,
    expandConnections: true,
    nodes: [{ ...row("weak"), strength: 0, causedById: "cause" }],
  }
  const pushed = [{ record: row("weak"), score: 0.02 }]
  const db = Layer.succeed(Storage, {
    save: Effect.succeed,
    read: () => Effect.die("unexpected read"),
    search: () => Effect.succeed(pushed),
  })
  const memory = createMemory(Layer.merge(db, makeMultiSignalAlgorithm(options)))
  try {
    expect(await memory.recall(request)).toEqual(pushed)
  } finally {
    await memory.close()
  }
})

test("invalid strengths, IDs, duplicate nodes and malformed edges fail at assembly", () => {
  const node = { id: "self", namespace }
  const edges = [{ id: "e", weight: Infinity }]
  const sparseNodes: RecallNode[] = []
  sparseNodes.length = 1
  const sparseEdges: { id: string; weight: number }[] = []
  sparseEdges.length = 1
  const invalid: MultiSignalOptions[] = [
    { minStrength: NaN },
    { minStrength: 1.1 },
    { nodes: [node, node] },
    { nodes: [{ ...node, id: "" }] },
    { nodes: [{ ...node, namespace: "\ud800" }] },
    { nodes: [{ ...node, strength: -0.01 }] },
    { nodes: [{ ...node, connections: edges }] },
    { nodes: [{ ...node, causedById: " " }] },
    { nodes: sparseNodes },
    { nodes: [{ ...node, connections: sparseEdges }] },
  ]
  for (const options of invalid) {
    expect(() => makeMultiSignalAlgorithm(options)).toThrow(RangeError)
    expect(() => withEmbeddings("equal", options)).toThrow(RangeError)
  }
})
