import { expect, test } from "vite-plus/test"
import { Layer } from "effect"
import {
  Bm25Memory,
  createMemory,
  InMemoryStorage,
  MiniSearchAlgorithm,
} from "@aura-memory/service-memory"
import corpus from "../../../fixtures/evaluation/lexical-quality.json" with { type: "json" }
import golden from "../../../fixtures/golden/phase-2/lexical-quality.json" with { type: "json" }
import { compare, replay } from "../evaluation/compare.ts"

test("the frozen labels point to real documents and cover each query exactly once", () => {
  const ids = new Set(corpus.documents.map((doc) => doc.id))
  expect(ids.size).toBe(40)
  expect(new Set(corpus.queries.map((q) => q.id)).size).toBe(21)
  for (const q of corpus.queries) {
    const labels = [...q.direct, ...q.supporting]
    expect(
      labels.every((id) => ids.has(id)),
      q.id,
    ).toBe(true)
    expect(q.intent.trim(), q.id).not.toBe("")
  }
  expect(golden.cases.map((c) => c.input)).toEqual(
    corpus.queries.map(({ id, query }) => ({ id, query })),
  )
})

test("packed BM25 matches Rust exactly, then both adapters are assessed against independent labels", async () => {
  const { documents, queries, bm25, mini, changed } = await compare()
  expect(await replay(undefined)).toEqual(bm25.rows)
  expect([documents, queries]).toEqual([40, 21])
  expect([golden.namespace, golden.limit]).toEqual(["lab", 3])
  expect(
    bm25.rows.map(({ ids, scores }) => ids.map((id, i) => ({ id, score: scores[i] }))),
  ).toEqual(golden.cases.map((row) => row.expected))
  const tolerance = 1e-12 // Only for aggregate metrics. Hit scores above must match exactly.
  for (const [adapter, recall, ndcg] of [
    [bm25, 0.7222222222222222, 0.7262507679129145],
    [mini, 0.6984126984126984, 0.7100468956726759],
  ] as const) {
    expect(adapter.direct).toBe(15)
    expect(adapter.rows.find((row) => row.id === "q04")?.entries).toEqual(["m10", "m24"])
    expect(adapter.rows.find((row) => row.id === "q08")?.entries).toEqual(["m04"])
    expect(Math.abs(adapter.recall - recall)).toBeLessThan(tolerance)
    expect(Math.abs(adapter.ndcg - ndcg)).toBeLessThan(tolerance)
    expect(adapter.rows.filter((row) => !row.ids.length).map((row) => row.id)).toEqual([
      "q05",
      "q12",
    ])
  }
  expect(changed).toEqual({ first: [], members: ["q08"], orderOnly: ["q02", "q07"], capsule: [] })
})

test("post-hoc ID swap removes the measured advantage without changing the frozen labels", async () => {
  const swapped = await replay(Layer.merge(InMemoryStorage, MiniSearchAlgorithm), "swapIds")
  const reference = await replay(Bm25Memory)
  const scores = (rows: typeof reference) =>
    rows.map(({ top1, recall, ndcg }) => [top1, recall, ndcg])
  expect(scores(swapped)).toEqual(scores(reference))
  expect(scores(await replay(Bm25Memory, "swapIds"))).toEqual(scores(reference))
})

for (const [name, layer] of [
  ["BM25", Bm25Memory],
  ["MiniSearch", Layer.merge(InMemoryStorage, MiniSearchAlgorithm)],
] as const) {
  test(name + " keeps whole terms, exact IDs and budget cuts on repeated reads", async () => {
    const memory = createMemory(layer)
    const namespace = "lab"
    const request = { namespace, query: "err_auth_431", at: 100, limit: 3 }
    try {
      await memory.remember({
        namespace,
        id: "m",
        content: "ERR_AUTH_431 今天吃苹果 " + "星".repeat(40),
      })
      const hits = await memory.recall(request)
      expect(hits.map((hit) => hit.record.id)).toEqual(["m"])
      expect(await memory.recall(request)).toEqual(hits)
      for (const query of ["431", "苹果", "!?"])
        expect(await memory.recall({ ...request, query })).toEqual([])
      expect((await memory.contextCapsule(request, 24)).entries).toEqual([])
      const capsule = await memory.contextCapsule(request, 25)
      expect(capsule.entries[0]?.truncated).toBe(true)
      expect(capsule.estimatedTokens).toBe(25)
    } finally {
      await memory.close()
    }
  })
}
