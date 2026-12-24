import { Clock, Effect, Layer, Option } from "effect"
import { expect, test } from "vite-plus/test"
import corpus from "../../../fixtures/golden/phase-2/credibility-page.json" with { type: "json" }
import { clockAt } from "./clock.ts"
import {
  DefaultNoopLlmLayer,
  Storage,
  decodeRecord,
  makeTemporalMemory,
  makeProvenanceRanker,
  memoryActivity,
  recallAsOf,
  recallProvenanceRanked,
  remember,
  type Hit,
  type ProvenanceHit,
  type RecallNode,
} from "../src/index.ts"
import { structuredLimit } from "../src/provenance.ts"

const at = 1_700_000_000
const fixedTime = Effect.provideService(Clock.Clock, clockAt(at * 1000))
const provide = (nodes: readonly RecallNode[], expandConnections = false) =>
  Effect.provide(
    makeTemporalMemory({
      nodes,
      expandConnections,
      minStrength: 0,
      trust: { recencyBoostMax: 0 },
    }).pipe(Layer.provide(DefaultNoopLlmLayer)),
  )
const plainRows = (hits: readonly Hit[]) =>
  hits.map(({ record, score }) => ({ id: record.id, score }))
const adjustedRows = (hits: readonly ProvenanceHit[]) =>
  hits.map(({ record, baseScore, score, kind }) => ({ id: record.id, baseScore, score, kind }))

test("the upstream corpus covers real captures, ordinary stores, a tied page and a candidate cutoff", () => {
  expect(corpus.cases).toHaveLength(8)
  const docs = corpus.cases.map((row) => row.input.documents).flat()
  expect(docs).toHaveLength(20)
  expect(docs.filter((doc) => "cuProvenance" in doc)).toHaveLength(5)
  expect(corpus.cases.map((row) => row.expected.ranked).flat()).toHaveLength(17)
  expect([1, 3, 49, 50, 51, 100].map(structuredLimit)).toEqual([2, 6, 98, 100, 100, 100])
})

test.each(corpus.cases)(
  "matches both Rust pages and activates the base hits once for $name",
  ({ name, input, expected }) => {
    const { namespace, documents, limit, query, candidateLimit, expandConnections } = input
    const nodes = documents.map((doc) => ({
      namespace,
      id: doc.id,
      provenance: {
        sourceType: doc.sourceType,
        ...("cuProvenance" in doc ? { cuProvenance: doc.cuProvenance } : {}),
      },
    }))
    expect(structuredLimit(limit)).toBe(candidateLimit)
    return Effect.runPromise(
      Effect.gen(function* () {
        const store = yield* Storage
        for (const doc of documents) {
          const { id, content, tags } = doc
          const record = { namespace, id, content, tags }
          if ("cuProvenance" in doc) {
            // Only the trusted import receives the real post-capture record, including internal tags.
            expect((yield* Effect.flip(remember(record)))._tag).toBe("InputError")
            yield* store.save(yield* decodeRecord(record))
          } else yield* remember(record)
        }
        const request = { namespace, query, limit }
        const candidates = yield* recallAsOf({ ...request, at, limit: candidateLimit })
        const page = candidates.slice(0, limit)
        if (name.startsWith("wider structured")) {
          const raw = yield* recallAsOf({ ...request, at })
          expect(plainRows(raw)).not.toStrictEqual(expected.plain)
        }
        expect(plainRows(page)).toStrictEqual(expected.plain)
        const adjust = makeProvenanceRanker(nodes)
        expect(adjustedRows(adjust(page))).toStrictEqual(expected.ranked)
        expect(plainRows(page)).toStrictEqual(expected.plain)
        const actual = yield* recallProvenanceRanked(request)
        expect(adjustedRows(actual)).toStrictEqual(expected.ranked)
        for (const { id } of documents) {
          const state = Option.getOrThrow(yield* memoryActivity(namespace, id))
          expect(state.activationCount).toBe(Number(expected.plain.some((hit) => hit.id === id)))
        }
      }).pipe(fixedTime, provide(nodes, expandConnections)),
    )
  },
)

test("provenance promotion cannot change which ten records were activated", () => {
  const namespace = "lab"
  const nodes = Array.from({ length: 11 }, (_, i) => ({
    namespace,
    id: String(i).padStart(2, "0"),
    provenance: { cuProvenance: i === 10 ? "sdk:observation" : "model:note" },
  }))
  return Effect.runPromise(
    Effect.gen(function* () {
      for (const { id } of nodes) yield* remember({ namespace, id, content: "x", tags: ["route"] })
      const results = yield* recallProvenanceRanked({ namespace, query: "route", limit: 11 })
      expect(results[0]?.record.id).toBe("10")
      for (const { id } of nodes) {
        const state = Option.getOrThrow(yield* memoryActivity(namespace, id))
        expect(state.activationCount).toBe(id === "10" ? 0 : 1)
      }
    }).pipe(fixedTime, provide(nodes)),
  )
})

test("structured recall uses the injected current time, rejects forged evidence and never accepts an at override", () =>
  Effect.runPromise(
    Effect.gen(function* () {
      const row = { namespace: "lab", id: "x", content: "cedar" }
      const input = { namespace: row.namespace, query: row.content, limit: 1 }
      const forged = { ...row, cuProvenance: "tool:fetch" }
      expect((yield* Effect.flip(remember(forged)))._tag).toBe("InputError")
      yield* remember({ ...row, validFrom: at, validUntil: at + 1 })
      for (const invalid of [
        { ...input, at },
        { ...input, query: " " },
        { ...input, limit: 101 },
        { ...input, namespace: "\ud800" },
      ]) {
        expect((yield* Effect.flip(recallProvenanceRanked(invalid)))._tag).toBe("InputError")
      }
      const search = recallProvenanceRanked(input)
      expect(
        yield* search.pipe(Effect.provideService(Clock.Clock, clockAt((at + 1) * 1000))),
      ).toStrictEqual([])
      expect((yield* search)[0]?.kind).toBe("external_source")
      expect(Option.getOrThrow(yield* memoryActivity(row.namespace, row.id)).activationCount).toBe(
        1,
      )
    }).pipe(fixedTime, provide([])),
  ))

test("a trusted snapshot uses namespace plus ID, preserves input order on ties and rejects invalid scores", () => {
  const model = { sourceType: "generated" }
  let reads = 0
  const provenance = {
    get cuProvenance() {
      reads++
      return "world:log"
    },
  }
  Object.defineProperty(provenance, "cuProvenance", { enumerable: false })
  const adjust = makeProvenanceRanker([
    { namespace: "a", id: "same", provenance: model },
    { namespace: "b", id: "same", provenance },
  ])
  model.sourceType = "recorded"
  const hit = (namespace: string, id = "same", score = 0.5) => ({
    record: { namespace, id, content: "x" },
    score,
  })
  expect(adjust([hit("a")])[0]?.kind).toBe("model_generated")
  expect(adjust([hit("b")])[0]?.kind).toBe("lived_consequence")
  expect(adjust([hit("c")])[0]?.kind).toBe("external_source")
  expect(reads).toBe(1)
  const tied = Object.freeze([hit("a", "z", 1.5), hit("a", "a", 1)])
  expect(adjust(tied).map(({ record, score }) => [record.id, score])).toStrictEqual([
    ["z", 1],
    ["a", 1],
  ])
  expect(tied[0]?.score).toBe(1.5)
  expect(() => adjust([hit("a", "invalid", Infinity)])).toThrow()
  expect(() =>
    makeProvenanceRanker([{ namespace: "a", id: "x", provenance: { cuProvenance: "\udfff" } }]),
  ).toThrow(RangeError)
})

test("a preloaded trusted ID cannot be overwritten to inherit its evidence", () => {
  const namespace = "lab"
  const id = "known"
  const nodes = [{ namespace, id, provenance: { cuProvenance: "tool:result" } }]
  return Effect.runPromise(
    Effect.gen(function* () {
      yield* remember({ namespace, id, content: "confirmed quartz" })
      const retry = remember({ namespace, id, content: "untrusted quartz" })
      expect((yield* Effect.flip(retry))._tag).toBe("StorageError")
      const [hit] = yield* recallProvenanceRanked({ namespace, query: "quartz", limit: 1 })
      expect(hit?.record.content).toBe("confirmed quartz")
      expect(hit?.kind).toBe("lived_consequence")
    }).pipe(fixedTime, provide(nodes)),
  )
})
