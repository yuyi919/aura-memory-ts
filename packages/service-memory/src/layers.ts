import { Clock, Effect, Layer } from "effect"
import { unixSeconds } from "./time.ts"
import { Storage } from "./storage.ts"
import { decodeRecord } from "./model.ts"
import { pack } from "./algorithm.ts"
import { createBm25Ranker } from "./bm25.ts"
import { rankMiniSearch } from "./minisearch.ts"
import { prepareRecall, type MultiSignalOptions } from "./expansion.ts"
import { compileRerank } from "./cognitive-rerank.ts"
import { selectRecallPage } from "./recall-page.ts"
import { createMultiSignalSearch } from "./multisignal.ts"
import {
  AlgorithmError,
  AuraAlgorithm,
  StorageError,
  type MemoryRecord,
  type Hit,
  type RecallQuery,
} from "./generated/memory.ts"

// @aura-source src/record.rs:L214-L252
export function snapshotRecord(record: MemoryRecord): MemoryRecord {
  const { id, namespace, content, validFrom, validUntil, tags, pinned } = record
  return Object.freeze({
    id,
    namespace,
    content,
    ...(pinned === undefined ? {} : { pinned }),
    ...(validFrom === undefined ? {} : { validFrom }),
    ...(validUntil === undefined ? {} : { validUntil }),
    ...(tags === undefined ? {} : { tags: Object.freeze([...tags]) }),
  })
}

// The caller supplies identity. One map per acquisition keeps runtimes independent.
export const InMemoryStorage = Layer.sync(Storage, () => {
  const namespaces = new Map<string, Map<string, MemoryRecord>>()
  return Storage.of({
    save: (record) =>
      decodeRecord(record).pipe(
        Effect.mapError(() => new StorageError({ reason: "invalid memory record" })),
        Effect.flatMap((decoded) => {
          const snapshot = snapshotRecord(decoded)
          const { namespace, id } = snapshot
          const rows = namespaces.get(namespace) ?? new Map<string, MemoryRecord>()
          if (rows.has(id)) return Effect.fail(new StorageError({ reason: "duplicate id" }))
          rows.set(id, snapshot)
          namespaces.set(namespace, rows)
          return Effect.succeed(snapshot)
        }),
      ),
    read: (namespace) => Effect.sync(() => Array.from(namespaces.get(namespace)?.values() ?? [])),
  })
})

// @aura-source src/lexical.rs:L122-L232
// @aura-source src/context_capsule.rs:L292-L333
type Rank = (records: readonly MemoryRecord[], request: RecallQuery) => readonly Hit[]

export function tryRank<A>(run: () => A) {
  return Effect.try({
    try: run,
    catch: () => new AlgorithmError({ reason: "lexical ranking failed" }),
  })
}

export function rankingService(rank: typeof AuraAlgorithm.Service.rank) {
  return AuraAlgorithm.of({
    rank,
    pack: (hits, namespace, budget) =>
      Effect.try({
        try: () => pack(hits, namespace, budget),
        catch: () => new AlgorithmError({ reason: "capsule packing failed" }),
      }),
  })
}

function rankingLayer(acquire: () => Rank) {
  return Layer.sync(AuraAlgorithm, () => {
    const rank = acquire()
    return rankingService((records, request) => tryRank(() => rank(records, request)))
  })
}

// Constructing the layers does not acquire resources. Let browser builds omit unused adapters.
export const Bm25Algorithm = /* @__PURE__ */ rankingLayer(createBm25Ranker)
export const MiniSearchAlgorithm = /* @__PURE__ */ rankingLayer(() => rankMiniSearch)

// @aura-source src/recall.rs:L824-L841
// System time is independent of the query's business-time visibility.
export function rankAtClock(
  plan: ReturnType<typeof prepareRecall>,
  rank: (nowUnix?: number) => readonly Hit[],
) {
  return plan?.guard
    ? Effect.flatMap(Clock.currentTimeMillis, (ms) =>
        tryRank(() => rank(unixSeconds(Math.max(0, ms)))),
      )
    : tryRank(() => rank())
}

// @aura-source src/recall.rs:L1661-L1716
export function makeMultiSignalAlgorithm(options?: MultiSignalOptions) {
  const plan = prepareRecall(options)
  const rerank = compileRerank(options)
  return Layer.sync(AuraAlgorithm, () => {
    const search = createMultiSignalSearch(plan)
    return rankingService((records, request) =>
      rankAtClock(plan, (now) => {
        const page = selectRecallPage(records, request, rerank)
        return page.finish(search(page.records, page.request, "equal", undefined, now).ranked)
      }),
    )
  })
}
export const MultiSignalAlgorithm = /* @__PURE__ */ makeMultiSignalAlgorithm()

export const LexicalAlgorithm = Bm25Algorithm
export const Bm25Memory = /* @__PURE__ */ Layer.merge(InMemoryStorage, Bm25Algorithm)
export const MemoryLive = Bm25Memory
export const MiniSearchMemory = /* @__PURE__ */ Layer.merge(InMemoryStorage, MiniSearchAlgorithm)
export const MultiSignalMemory = /* @__PURE__ */ Layer.merge(InMemoryStorage, MultiSignalAlgorithm)
