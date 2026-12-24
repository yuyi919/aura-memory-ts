// @aura-source src/recall.rs:L29-L29
// @aura-source src/recall.rs:L271-L343
import { topHits } from "./bm25.ts"
import type { Hit, MemoryRecord } from "./generated/memory.ts"

export type FusionMode = "equal" | "embedding_only" | "family" | "bm25_embedding"
type Ranked = readonly Hit[]
type Signals = { sdr: Ranked; bm25: Ranked; ngram: Ranked; tags: Ranked }
const k = 60
const f32 = Math.fround

// @aura-source src/recall.rs:L276-L297
// @aura-source src/recall.rs:L353-L398
// RRF consumes ranks, not raw scores. The intermediate family merge stays unnormalized.
function sumRanks(lists: readonly Ranked[]): Hit[] {
  const scores = new Map<string, Hit>()
  for (const list of lists) {
    for (const [rank, { record }] of list.entries()) {
      const contribution = f32(1 / (k + rank + 1))
      const score = f32((scores.get(record.id)?.score ?? 0) + contribution)
      scores.set(record.id, { record, score })
    }
  }
  return Array.from(scores.values())
}

// @aura-source src/recall.rs:L310-L343
// @aura-source src/recall.rs:L1684-L1705
function arrange({ sdr, bm25, ngram, tags }: Signals, embedding: Ranked, mode: FusionMode) {
  const lexical = [sdr, bm25, ngram, tags].filter((list) => list.length > 0)
  if (!embedding.length) return lexical
  switch (mode) {
    case "embedding_only":
      return [embedding]
    case "family": {
      const family = sumRanks(lexical)
      return family.length ? [topHits(family, family.length), embedding] : [embedding]
    }
    case "bm25_embedding":
      return bm25.length ? [bm25, embedding] : [embedding]
    default:
      return [...lexical, embedding]
  }
}

// @aura-source src/recall.rs:L353-L398
export function fuseSignals(
  signals: Signals,
  embedding: Ranked,
  mode: FusionMode,
  limit: number,
  eligible?: (record: MemoryRecord) => boolean,
) {
  const lists = arrange(signals, embedding, mode)
  if (!lists.length) return { lists, fused: [] }
  const maximum = f32(lists.length / (k + 1))
  const normalized = sumRanks(lists).map(({ record, score }) => ({
    record,
    score: f32(score / maximum),
  }))
  // Filtering a signal first would promote its next rank. Filtering the page
  // after truncation would leave valid lower-ranked candidates out.
  const candidates = eligible ? normalized.filter(({ record }) => eligible(record)) : normalized
  return { lists, fused: topHits(candidates, limit) }
}
