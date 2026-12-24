export {
  decodeRecord,
  decodeQuery,
  decodeBudget,
  InputError,
  type MemoryRecord,
  type RecallQuery,
} from "./model.ts"
export {
  AlgorithmError,
  AuraLLM as LLM,
  EmbeddingError,
  type EmbedKind,
  StorageError,
  type MemoryActivity,
  type StructuredQuery,
  type ProvenanceKind,
  type ProvenanceHit,
  type Capsule,
  type CapsuleEntry,
  type Hit,
} from "./generated/memory.ts"
export { Storage } from "./storage.ts"
export { AuraAlgorithm as Algorithm } from "./generated/memory.ts"
export {
  remember,
  recall,
  recallAsOf,
  recallAt,
  recallProvenanceRanked,
  memoryActivity,
  contextCapsule,
} from "./api.ts"
export {
  InMemoryStorage,
  LexicalAlgorithm,
  MemoryLive,
  Bm25Algorithm,
  Bm25Memory,
  MiniSearchAlgorithm,
  MiniSearchMemory,
  makeMultiSignalAlgorithm,
  MultiSignalAlgorithm,
  MultiSignalMemory,
} from "./layers.ts"
export { createMemory } from "./client.ts"
export { DefaultNoopLlmLayer, withEmbeddings } from "./embedding-layer.ts"
export type { FusionMode } from "./fusion.ts"
export type { MultiSignalOptions, RecallNode, RecallProvenance } from "./expansion.ts"
export type { TrustSettings } from "./trust.ts"
export { makeTemporalMemory } from "./temporal.ts"
export { SourceCredibility } from "./credibility.ts"
export { makeProvenanceRanker } from "./provenance.ts"
