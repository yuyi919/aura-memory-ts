import { Effect, Layer } from "effect"
import { pack } from "./algorithm.ts"
import { rankBm25 } from "./bm25.ts"
import { rankMiniSearch } from "./minisearch.ts"
import {
  AlgorithmError,
  AuraAlgorithm,
  AuraStorage,
  StorageError,
  type MemoryRecord,
  type Hit,
  type RecallQuery,
} from "./generated/memory.ts"

// @aura-source src/record.rs:L214-L252
// The caller supplies identity. One map per acquisition keeps runtimes independent.
export const InMemoryStorage = Layer.sync(AuraStorage, () => {
  const namespaces = new Map<string, Map<string, MemoryRecord>>()
  return AuraStorage.of({
    save: (record) =>
      Effect.suspend(() => {
        const rows = namespaces.get(record.namespace) ?? new Map<string, MemoryRecord>()
        if (rows.has(record.id)) return Effect.fail(new StorageError({ reason: "duplicate id" }))
        const snapshot = Object.freeze({ ...record })
        rows.set(record.id, snapshot)
        namespaces.set(record.namespace, rows)
        return Effect.succeed(snapshot)
      }),
    read: (namespace) => Effect.sync(() => Array.from(namespaces.get(namespace)?.values() ?? [])),
  })
})

// @aura-source src/lexical.rs:L122-L232
// @aura-source src/context_capsule.rs:L292-L333
function lexicalLayer(
  rank: (records: readonly MemoryRecord[], request: RecallQuery) => readonly Hit[],
) {
  return Layer.succeed(AuraAlgorithm, {
    rank: (records, request) =>
      Effect.try({
        try: () => rank(records, request),
        catch: () => new AlgorithmError({ reason: "lexical ranking failed" }),
      }),
    pack: (hits, namespace, budget) =>
      Effect.try({
        try: () => pack(hits, namespace, budget),
        catch: () => new AlgorithmError({ reason: "capsule packing failed" }),
      }),
  })
}

// Constructing the layers does not acquire resources. Let browser builds omit unused adapters.
export const Bm25Algorithm = /* @__PURE__ */ lexicalLayer(rankBm25)
export const MiniSearchAlgorithm = /* @__PURE__ */ lexicalLayer(rankMiniSearch)

// Keep the public default stable. Regression tests opt into the Rust reference layer.
export const LexicalAlgorithm = MiniSearchAlgorithm
export const MemoryLive = Layer.merge(InMemoryStorage, LexicalAlgorithm)
export const Bm25Memory = /* @__PURE__ */ Layer.merge(InMemoryStorage, Bm25Algorithm)
