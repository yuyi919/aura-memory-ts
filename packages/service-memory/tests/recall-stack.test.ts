import { Clock, Effect, Layer, Option } from "effect"
import { expect, test } from "vite-plus/test"
import {
  Algorithm,
  DefaultNoopLlmLayer,
  InMemoryStorage,
  makeMultiSignalAlgorithm,
  makeTemporalMemory,
  withEmbeddings,
  recall,
  recallAsOf,
  recallProvenanceRanked,
  contextCapsule,
  memoryActivity,
  remember,
  previewCognitiveRerank,
  type Hit,
  type RerankEvidence,
} from "../src/index.ts"
import { clockAt } from "./clock.ts"
import { f32Hex, readF32 } from "./float-fixture.ts"
import { beliefPage } from "./rerank-page.ts"
import { signalSources } from "./rerank-evidence.ts"
import stackOracle from "../../../fixtures/golden/phase-4/recall-stack.json" with { type: "json" }

const stackScope = { namespace: "lab", at: 500 }
const stackClock = Effect.provideService(Clock.Clock, clockAt(stackScope.at * 1000))
const traceHits = (rows: readonly Hit[]) =>
  rows.map(({ record, score }) => ({ id: record.id, score: f32Hex(score) }))

type StackInput = (typeof stackOracle.cases)[number]["input"]
function stackEvidence(input: StackInput) {
  const { namespace } = stackScope
  const { evidence } = beliefPage(
    input.documents
      .filter((row) => !row.id.startsWith("other-"))
      .map((row) => ({ ...row, score: "00000000" })),
    namespace,
  )
  const records = input.documents.map(({ id, content }) => ({ id, content, namespace }))
  expect(evidence.records).toStrictEqual(records)
  const { conceptRow, signalPattern, signalHint } = signalSources(stackScope)
  const concepts = input.concepts.map(({ id, strength, recordIds, state }) => {
    expect(state).toBe("stable")
    return {
      ...conceptRow(id, readF32(strength), recordIds),
      beliefIds: ["cluster-a", "cluster-b"],
    }
  })
  const patterns = input.patterns.map(
    ({ id, strength, causeRecordIds, effectRecordIds, state }) => {
      const p = signalPattern(id, readF32(strength), causeRecordIds, effectRecordIds)
      expect(p.score.assessment.state).toBe(state)
      return p
    },
  )
  const hints = input.hints.map(
    ({ id, strength, actionKind, causeRecordIds, supportingRecordIds, state }) => {
      expect([state, actionKind]).toStrictEqual(["Stable", "Prefer"])
      return signalHint(
        id,
        "Prefer",
        causeRecordIds,
        supportingRecordIds,
        "Stable",
        readF32(strength),
      )
    },
  )
  const enabled = (layer: string) => input.layers.includes(layer)
  const rerank: RerankEvidence = {
    ...stackScope,
    records,
    ...(enabled("belief") ? { beliefs: evidence.beliefs } : {}),
    ...(enabled("concept") ? { concepts } : {}),
    ...(enabled("causal") ? { causal: { mode: "StrictRepeatedWindows", patterns } } : {}),
    ...(enabled("policy") ? { hints } : {}),
  }
  const nodes = records.map(({ namespace, id }) => ({
    id,
    namespace,
    provenance: { sourceType: "recorded", source: "agent-interactive", trustScore: 1 },
  }))
  return {
    records,
    rerank,
    base: { nodes, minStrength: 0, expandConnections: false, trust: { recencyBoostMax: 0 } },
  }
}

for (const { name, input, expected } of stackOracle.cases) {
  test("Rust recall through admission " + name, async () => {
    const { records, rerank, base } = stackEvidence(input)
    const options = { ...base, rerank }
    const request = { ...stackScope, query: input.query, limit: input.topK }
    const budget =
      input.structured || input.layers.length ? Math.min(100, 2 * input.topK) : input.topK
    const wide = { ...request, limit: budget }
    const raw = await Effect.runPromise(
      Effect.gen(function* () {
        const algorithm = yield* Algorithm
        return yield* algorithm.rank(records, wide)
      }).pipe(Effect.provide(makeMultiSignalAlgorithm(base)), stackClock),
    )
    expect(traceHits(raw)).toStrictEqual(expected.raw)
    const ranked = previewCognitiveRerank(rerank, raw, input.topK)
    expect(traceHits(ranked.hits)).toStrictEqual(expected.reranked)
    const lost = new Set(input.documents.filter((r) => r.role === "loser").map((r) => r.id))
    const removed = ranked.hits.filter(
      (h) => input.layers.includes("belief") && lost.has(h.record.id),
    )
    expect(removed.length).toBe(expected.removed)
    if (input.structured) {
      const temporal = makeTemporalMemory(options).pipe(Layer.provide(DefaultNoopLlmLayer))
      await Effect.runPromise(
        Effect.gen(function* () {
          for (const row of records) yield* remember(row)
          expect(traceHits(yield* recallAsOf(wide))).toStrictEqual(expected.raw)
          const hits = yield* recallProvenanceRanked({
            namespace: request.namespace,
            query: request.query,
            limit: request.limit,
          })
          expect(
            traceHits(hits.map(({ record, baseScore }) => ({ record, score: baseScore }))),
          ).toStrictEqual(expected.hits)
          const admitted = new Set(expected.hits.map((row) => row.id))
          for (const { id, namespace } of records) {
            const activity = Option.getOrThrow(yield* memoryActivity(namespace, id))
            expect(activity.activationCount).toBe(Number(admitted.has(id)))
          }
        }).pipe(Effect.provide(temporal), stackClock),
      )
      return
    }
    const act = Effect.gen(function* () {
      for (const row of records) yield* remember(row)
      const hits = yield* recall(request)
      expect(traceHits(hits)).toStrictEqual(expected.hits)
      const context = yield* contextCapsule(request, 32768)
      expect(context.entries.map((entry) => entry.id)).toStrictEqual(
        expected.hits.map((row) => row.id),
      )
    })
    await Effect.runPromise(
      act.pipe(
        Effect.provide(Layer.merge(InMemoryStorage, makeMultiSignalAlgorithm(options))),
        stackClock,
      ),
    )
    const embedded = withEmbeddings("equal", options).pipe(
      Layer.provide(Layer.merge(InMemoryStorage, DefaultNoopLlmLayer)),
    )
    await Effect.runPromise(act.pipe(Effect.provide(embedded), stackClock))
  })
}
