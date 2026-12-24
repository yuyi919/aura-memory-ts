import { createBm25Ranker, LexicalIndex, topHits } from "./bm25.ts"
import type { prepareRecall } from "./expansion.ts"
import type { Hit, MemoryRecord, RecallQuery } from "./generated/memory.ts"
import { fuseSignals, type FusionMode } from "./fusion.ts"
import { InvertedIndex } from "./inverted-index.ts"
import { isVisible, lowercase } from "./lexical.ts"
import { NgramIndex } from "./ngram.ts"
import { SdrEncoder } from "./sdr.ts"

const f32 = Math.fround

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
// Historical queries project a subset of a namespace index. An early cutoff
// may contain only expired or not-yet-known rows, so widen before giving up.
function widen(
  limit: number,
  initial: number,
  collect: (pool: number) => { hits: Hit[]; count: number },
) {
  // Direct Algorithm consumers can bypass the facade's limit validation.
  if (!Number.isSafeInteger(limit) || limit < 1) return []
  let pool = initial
  for (;;) {
    const { hits, count } = collect(pool)
    if (hits.length >= limit || count < pool || pool >= limit * 256) return hits
    pool *= 4
  }
}

function buildIndex(rows: readonly MemoryRecord[], historical: boolean) {
  const namespace = rows[0]?.namespace
  const lexical = historical ? LexicalIndex.fromRecords(rows) : undefined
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
    if (documents.size !== records.length || records[0]?.namespace !== namespace) return false
    let i = 0
    for (const [id, { content }] of documents) {
      const record = records[i++]
      if (record?.id !== id || record.content !== content) return false
    }
    return true
  }

  function collectors(records: readonly MemoryRecord[], query: string) {
    const current = new Map(records.map((row) => [row.id, row]))
    const vector = encoder.query(query)
    function sdr(limit: number) {
      const candidates = widen(limit, 2 * limit, (pool) => {
        const rows = postings.search(vector.all, pool, 1)
        const hits: Hit[] = []
        for (const { id } of rows) {
          const record = current.get(id)
          if (!record) continue
          const document = documents.get(id)
          if (!document) throw new Error("missing SDR vector")
          const score = encoder.similarity(vector, document.bits)
          if (score > 0) hits.push({ record, score })
        }
        return { hits, count: rows.length }
      })
      return topHits(candidates, limit)
    }
    function ngram(limit: number) {
      return widen(limit, 4 * limit, (pool) => {
        const rows = ngrams.search(query, pool)
        const hits: Hit[] = []
        for (const { id, score } of rows) {
          const record = current.get(id)
          if (record) hits.push({ record, score })
          if (hits.length === limit) break
        }
        return { hits, count: rows.length }
      })
    }
    // @aura-source src/recall.rs:L1679-L1681
    const bm25 = (limit: number) =>
      lexical?.search(query, limit, current, namespace === undefined ? [] : [namespace])
    return { sdr, ngram, bm25 }
  }
  return { matches, collectors }
}

// @aura-source src/record.rs:L286-L303
// @aura-source src/recall.rs:L1661-L1705
// Keep just the most recent corpus per Algorithm acquisition.
export function createMultiSignalSearch(
  plan?: ReturnType<typeof prepareRecall>,
  historical = false,
) {
  const rankBm25 = createBm25Ranker()
  let index: ReturnType<typeof buildIndex> | undefined
  return (
    records: readonly MemoryRecord[],
    { namespace, query, at, limit: topK }: RecallQuery,
    mode: FusionMode = "equal",
    collectEmbedding?: (visible: readonly MemoryRecord[]) => readonly Hit[],
    nowUnix?: number,
    known?: (record: MemoryRecord) => boolean,
  ) => {
    // Direct Algorithm callers can provide getters or non-enumerable fields.
    // Read the same four fields once and vary only the candidate budget.
    const request = { namespace, query, at, limit: topK }
    const page = (limit: number) => (limit === topK ? request : { namespace, query, at, limit })
    const visible = records.filter(
      (record) => isVisible(record, request) && (!known || known(record)),
    )
    const corpus = historical ? records.filter((row) => row.namespace === namespace) : visible
    if (!index?.matches(corpus)) index = buildIndex(corpus, historical)
    // @aura-source src/recall.rs:L684-L715
    // @aura-source src/recall.rs:L1661-L1686
    // Widen each crowded lexical source independently. A vector list
    // has already been ranked and limited by its own collector.
    const indexed = index.collectors(visible, query)
    const collect = (run: (limit: number) => readonly Hit[]) =>
      plan?.guard ? plan.guard.collect(topK, run) : run(topK)
    const sdr = collect(indexed.sdr)
    const bm25 = collect((limit) => indexed.bm25(limit) ?? rankBm25(visible, page(limit)))
    const ngram = collect(indexed.ngram)
    const tags = collect((limit) => collectTags(visible, page(limit)))
    const signals = { sdr, bm25, ngram, tags }
    const embedding = collectEmbedding?.(visible) ?? []
    const { lists, fused } = fuseSignals(signals, embedding, mode, topK, plan?.eligible)
    const expanded = plan?.expand(visible, fused, topK, nowUnix) ?? {
      graph: fused,
      causal: fused,
      ranked: fused,
    }
    return { ...signals, lists, fused, ...expanded }
  }
}
