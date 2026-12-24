// @aura-source src/lexical.rs:L10-L75
// @aura-source src/lexical.rs:L109-L232
import type { Hit, MemoryRecord, RecallQuery } from "./generated/memory.ts"
import { idfLog } from "./idf-log.ts"
import { compareUtf8, isVisible, queryTerms, tokenize } from "./lexical.ts"
import { tieKey } from "./tie-key.ts"

// Round each operation in source order, including operands converted from integers.
// @aura-source src/lexical.rs:L10-L11
const f32 = Math.fround
const k1 = f32(1.2)
const b = f32(0.75)
const epsilon = 2 ** -23

// @aura-source src/lexical.rs:L182-L196
function inverseDocumentFrequency(count: number, frequency: number): number {
  const numerator = f32(f32(count - frequency) + 0.5)
  const denominator = f32(frequency + 0.5)
  return idfLog(1 + f32(numerator / denominator))
}

// @aura-source src/lexical.rs:L208-L214
function termScore(idf: number, frequency: number, length: number, averageLength: number): number {
  const ratio = f32(f32(length) / averageLength)
  const normalization = f32(f32(1 - b) + f32(b * ratio))
  const denominator = f32(frequency + f32(k1 * normalization))
  const numerator = f32(frequency * f32(k1 + 1))
  return f32(idf * f32(numerator / Math.max(denominator, epsilon)))
}

// Hash only tied contents and reuse each result within this sort.
// @aura-source src/lexical.rs:L218-L231
// @aura-source src/record.rs:L255-L260
export function topHits(hits: Hit[], limit: number): readonly Hit[] {
  const keys = new Map<string, bigint>()
  function key(content: string): bigint {
    let value = keys.get(content)
    if (value === undefined) {
      value = tieKey(content)
      keys.set(content, value)
    }
    return value
  }
  return hits
    .sort((left, right) => {
      if (left.score !== right.score) return right.score - left.score
      const a = key(left.record.content)
      const b = key(right.record.content)
      return a < b ? -1 : a > b ? 1 : compareUtf8(left.record.id, right.record.id)
    })
    .slice(0, limit)
}

type Document = { record: MemoryRecord; length: number }

// @aura-source src/lexical.rs:L122-L175
export function rankBm25(records: readonly MemoryRecord[], request: RecallQuery): readonly Hit[] {
  if (request.limit <= 0 || records.length === 0) return []
  const terms = queryTerms(request.query)
  if (terms.length === 0) return []

  // Store only queried postings, in summation order. All visible nonempty documents
  // contribute to the corpus statistics, even when they have no matching terms.
  // @aura-source src/lexical.rs:L39-L75
  // @aura-source src/record.rs:L286-L303
  const postings = new Map<string, Map<Document, number>>()
  for (const term of terms) postings.set(term, new Map())
  const ids = new Set<string>()
  let totalLength = 0
  for (const record of records) {
    if (!isVisible(record, request)) continue
    const tokens = tokenize(record.content)
    if (tokens.length === 0) continue
    if (ids.has(record.id)) throw new Error("duplicate visible document ID")
    ids.add(record.id)
    totalLength += tokens.length
    const document = { record, length: tokens.length }
    for (const token of tokens) {
      const posting = postings.get(token)
      if (posting) posting.set(document, (posting.get(document) ?? 0) + 1)
    }
  }

  // @aura-source src/lexical.rs:L171-L216
  if (ids.size === 0) return []
  const documentCount = f32(ids.size)
  const averageLength = Math.max(1, f32(f32(totalLength) / documentCount))
  const scores = new Map<Document, number>()
  for (const posting of postings.values()) {
    if (posting.size === 0) continue
    const idf = inverseDocumentFrequency(documentCount, f32(posting.size))
    for (const [document, frequency] of posting) {
      const score = termScore(idf, f32(frequency), document.length, averageLength)
      scores.set(document, f32((scores.get(document) ?? 0) + score))
    }
  }

  const hits = Array.from(scores, ([{ record }, score]) => ({ record, score }))
  return topHits(hits, request.limit)
}
