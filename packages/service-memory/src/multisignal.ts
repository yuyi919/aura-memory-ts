import { createBm25Ranker, topHits } from "./bm25.ts"
import type { Hit, MemoryRecord, RecallQuery } from "./generated/memory.ts"
import { InvertedIndex } from "./inverted-index.ts"
import { isVisible, lowercase } from "./lexical.ts"
import { NgramIndex } from "./ngram.ts"
import { SdrEncoder } from "./sdr.ts"

// @aura-source src/recall.rs:L29-L29
// @aura-source src/recall.rs:L310-L323
// @aura-source src/recall.rs:L353-L398
const k = 60
const f32 = Math.fround
function fuse(lists: readonly (readonly Hit[])[], limit: number): readonly Hit[] {
  const active = lists.filter((list) => list.length > 0)
  if (!active.length) return []
  const scores = new Map<string, Hit>()
  for (const list of active) {
    for (const [rank, { record }] of list.entries()) {
      const contribution = f32(1 / (k + rank + 1))
      const score = f32((scores.get(record.id)?.score ?? 0) + contribution)
      scores.set(record.id, { record, score })
    }
  }
  const maximum = f32(active.length / (k + 1))
  const normalized = Array.from(scores.values(), ({ record, score }) => ({
    record,
    score: f32(score / maximum),
  }))
  return topHits(normalized, limit)
}

// @aura-source src/aura.rs:L1934-L1943
// @aura-source src/recall.rs:L215-L269
// The tag index is keyed by raw labels. Only the union uses lowercase record tags.
// Scan the current visible view so changes to labels alone cannot reuse old matches.
function collectTags(records: readonly MemoryRecord[], { query, limit }: RecallQuery) {
  if (!records.some((record) => record.tags?.length)) return []
  const words = new Set((query.match(/\P{White_Space}+/gu) ?? []).map(lowercase))
  const hits: Hit[] = []
  for (const record of records) {
    if (!record.tags?.length) continue
    const distinct = new Set(record.tags)
    let intersection = 0
    for (const tag of distinct) if (words.has(tag)) intersection++
    if (!intersection) continue
    // Count the union without cloning an arbitrarily long query once per candidate.
    const extra = new Set<string>()
    for (const tag of distinct) {
      const key = lowercase(tag)
      if (!words.has(key)) extra.add(key)
    }
    const size = words.size + extra.size
    hits.push({ record, score: f32(f32(intersection) / f32(size)) })
  }
  return topHits(hits, limit)
}

// @aura-source src/recall.rs:L100-L171
// @aura-source src/recall.rs:L175-L201
// Only visible Working records enter either index, so no candidate can be lost
// to namespace filtering. The current projection has no protected records.
function buildIndex(rows: readonly MemoryRecord[]) {
  const encoder = new SdrEncoder()
  const postings = new InvertedIndex()
  const ngrams = new NgramIndex()
  const documents = new Map<string, { content: string; bits: Uint16Array }>()
  for (const { id, content } of rows) {
    if (documents.has(id)) throw new Error("duplicate visible document ID")
    const bits = encoder.encode(content)
    postings.add(id, bits)
    ngrams.add(id, content)
    documents.set(id, { content, bits })
  }

  // Preserve insertion order for the posting cutoff. Cache strings, not live
  // records: a read adapter can reuse a mutable row or replace its time fields.
  function matches(records: readonly MemoryRecord[]) {
    if (documents.size !== records.length) return false
    let i = 0
    for (const [id, { content }] of documents) {
      const record = records[i++]
      if (record?.id !== id || record.content !== content) return false
    }
    return true
  }

  function collect(records: readonly MemoryRecord[], { query, limit }: RecallQuery) {
    const current = new Map(records.map((row) => [row.id, row]))
    function lookup(id: string) {
      const record = current.get(id)
      if (!record) throw new Error("missing visible record")
      return record
    }
    const vector = encoder.query(query)
    const candidates: Hit[] = []
    for (const { id } of postings.search(vector.all, 2 * limit, 1)) {
      const document = documents.get(id)
      if (!document) throw new Error("missing SDR vector")
      const score = encoder.similarity(vector, document.bits)
      if (score > 0) candidates.push({ record: lookup(id), score })
    }
    const sdr = topHits(candidates, limit)
    const ngram = ngrams
      .search(query, limit)
      .map(({ id, score }) => ({ record: lookup(id), score }))
    return { sdr, ngram }
  }
  return { matches, collect }
}

// @aura-source src/record.rs:L286-L303
// @aura-source src/recall.rs:L1661-L1705
// Keep just the most recent visible corpus per Algorithm acquisition.
export function createMultiSignalSearch() {
  const rankBm25 = createBm25Ranker()
  let index: ReturnType<typeof buildIndex> | undefined
  return (records: readonly MemoryRecord[], request: RecallQuery) => {
    const visible = records.filter((record) => isVisible(record, request))
    if (!index?.matches(visible)) index = buildIndex(visible)
    const { sdr, ngram } = index.collect(visible, request)
    const bm25 = rankBm25(visible, request)
    const tags = collectTags(visible, request)
    const fused = fuse([sdr, bm25, ngram, tags], request.limit)
    return { sdr, bm25, ngram, tags, fused }
  }
}
