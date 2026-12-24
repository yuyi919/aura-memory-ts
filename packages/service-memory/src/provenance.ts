// @aura-source src/aura.rs:L3002-L3047
import { effectiveCredibility, kindFromRecord } from "./credibility.ts"
import { configureRecall, type RecallNode, type RecallProvenance } from "./expansion.ts"
import type { Hit, MemoryRecord, ProvenanceHit } from "./generated/memory.ts"
import { decodeSearchHits } from "./model.ts"

// @aura-source src/aura.rs:L3731-L3743
export function structuredLimit(limit: number) {
  return Math.min(100, 2 * limit)
}

// @aura-source src/aura.rs:L3035-L3047
export function rankByProvenance(
  hits: readonly Hit[],
  evidence: (record: MemoryRecord) => RecallProvenance | undefined,
): readonly ProvenanceHit[] {
  const adjusted = hits.map(({ record, score: baseScore }) => {
    const { sourceType, cuProvenance } = evidence(record) ?? {}
    const kind = kindFromRecord(record.tags, sourceType, cuProvenance)
    return { record, kind, baseScore, score: effectiveCredibility(baseScore, kind) }
  })
  // Array.sort is stable. No secondary ID, content key or domain reputation.
  return adjusted.sort((a, b) => b.score - a.score)
}

/** Adjust an existing top-K page without reading storage or activating it again. */
export function makeProvenanceRanker(nodes: readonly RecallNode[] = []) {
  const { metadata } = configureRecall({ nodes, trust: {} })
  return (hits: readonly Hit[]) =>
    rankByProvenance(decodeSearchHits(hits), (record) => metadata(record).provenance)
}
