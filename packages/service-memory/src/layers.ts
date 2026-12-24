import { Effect, Layer } from "effect"
import { pack, rank } from "./algorithm.ts"
import {
  AlgorithmError,
  AuraAlgorithm,
  AuraStorage,
  StorageError,
  type MemoryRecord,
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
export const LexicalAlgorithm = Layer.succeed(AuraAlgorithm, {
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

export const MemoryLive = Layer.merge(InMemoryStorage, LexicalAlgorithm)
