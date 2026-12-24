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

type Document = {
  namespace: string
  content: string
  length: number
  frequencies: Map<string, number>
}
type View = ReadonlyMap<string, MemoryRecord>

// @aura-source src/lexical.rs:L13-L36
export class LexicalIndex {
  readonly #documents = new Map<string, Document>()
  readonly #postings = new Map<string, Set<string>>()
  readonly #stats = new Map<string, { count: number; length: number }>()

  static fromRecords(records: Iterable<MemoryRecord>) {
    const index = new LexicalIndex()
    for (const { id, content, namespace } of records) index.add(id, content, namespace)
    return index
  }

  // @aura-source src/lexical.rs:L234-L236
  get documentCount() {
    return this.#documents.size
  }

  // @aura-source src/lexical.rs:L39-L75
  add(id: string, content: string, namespace: string) {
    const prior = this.#documents.get(id)
    if (prior?.content === content && prior.namespace === namespace) return true
    // Even a replacement that tokenizes to nothing erases the old postings.
    this.remove(id)
    const tokens = tokenize(content)
    if (!tokens.length) return false
    const frequencies = new Map<string, number>()
    for (const term of tokens) frequencies.set(term, (frequencies.get(term) ?? 0) + 1)
    for (const term of frequencies.keys()) {
      const posting = this.#postings.get(term) ?? new Set<string>()
      posting.add(id)
      this.#postings.set(term, posting)
    }
    const stats = this.#stats.get(namespace) ?? { count: 0, length: 0 }
    stats.count++
    stats.length += tokens.length
    this.#stats.set(namespace, stats)
    this.#documents.set(id, { namespace, content, length: tokens.length, frequencies })
    return true
  }

  // @aura-source src/lexical.rs:L77-L107
  remove(id: string): boolean {
    const document = this.#documents.get(id)
    if (!document) return false
    const stats = this.#stats.get(document.namespace)
    if (!stats) throw new Error("missing namespace statistics")
    stats.count--
    stats.length -= document.length
    if (!stats.count) this.#stats.delete(document.namespace)
    for (const term of document.frequencies.keys()) {
      const posting = this.#postings.get(term)
      if (posting?.delete(id) && !posting.size) this.#postings.delete(term)
    }
    return this.#documents.delete(id)
  }

  // @aura-source src/lexical.rs:L109-L118
  search(query: string, limit: number, records: View, namespaces: readonly string[]) {
    return this.searchWith(query, limit, records, namespaces, false)
  }

  // @aura-source src/lexical.rs:L122-L232
  searchWith(
    query: string,
    limit: number,
    records: View,
    namespaces: readonly string[],
    localStats: boolean,
  ): readonly Hit[] {
    if (limit <= 0 || !this.documentCount) return []
    return this.#score(queryTerms(query), limit, records, namespaces, localStats)
  }

  #score(
    terms: readonly string[],
    limit: number,
    records: View,
    namespaces: readonly string[],
    localStats: boolean,
  ): readonly Hit[] {
    if (!terms.length) return []
    let count = 0
    let length = 0
    if (localStats) {
      for (const [id, row] of records) {
        const document = this.#documents.get(id)
        if (document && namespaces.includes(row.namespace)) {
          count++
          length += document.length
        }
      }
    } else {
      // Rust sums per requested namespace, including repeated entries.
      for (const namespace of namespaces) {
        const stats = this.#stats.get(namespace)
        count += stats?.count ?? 0
        length += stats?.length ?? 0
      }
    }
    if (!count) return []
    const documentCount = f32(count)
    const averageLength = Math.max(1, f32(f32(length) / documentCount))
    const scores = new Map<string, number>()
    for (const term of terms) {
      const posting = this.#postings.get(term)
      if (!posting) continue
      // df uses the indexed namespace. Hit visibility and ties use the current view.
      let frequency = 0
      for (const id of posting) {
        if (localStats && !records.has(id)) continue
        const indexed = this.#documents.get(id)
        if (indexed && namespaces.includes(indexed.namespace)) frequency++
      }
      if (!frequency) continue
      const idf = inverseDocumentFrequency(documentCount, f32(frequency))
      for (const id of posting) {
        const record = records.get(id)
        if (!record || !namespaces.includes(record.namespace)) continue
        const doc = this.#documents.get(id)
        if (!doc) continue
        const score = termScore(idf, f32(doc.frequencies.get(term) ?? 0), doc.length, averageLength)
        scores.set(id, f32((scores.get(id) ?? 0) + score))
      }
    }
    const hits: Hit[] = []
    for (const [id, score] of scores) {
      const record = records.get(id)
      if (record) hits.push({ record, score })
    }
    return topHits(hits, limit)
  }

  // @aura-source src/record.rs:L286-L303
  // @aura-source src/lexical.rs:L39-L107
  // Public storage IDs are unique per namespace. Synchronize only the visible
  // corpus, never the whole store. Read fresh metadata even when terms are reused.
  rank(records: readonly MemoryRecord[], request: RecallQuery) {
    const terms = records.length && request.limit > 0 ? queryTerms(request.query) : []
    if (!terms.length) {
      this.#clear()
      return []
    }
    try {
      const visible = new Map<string, MemoryRecord>()
      for (const record of records) {
        if (!isVisible(record, request)) continue
        const { id, content, namespace } = record
        if (visible.has(id)) {
          if (!tokenize(content).length) continue
          throw new Error("duplicate visible document ID")
        }
        if (this.add(id, content, namespace)) visible.set(id, record)
      }
      for (const id of this.#documents.keys()) if (!visible.has(id)) this.remove(id)
      return this.#score(terms, request.limit, visible, [request.namespace], false)
    } catch (error) {
      // Never retain a partially synchronized corpus after a rejected snapshot.
      this.#clear()
      throw error
    }
  }

  #clear() {
    this.#documents.clear()
    this.#postings.clear()
    this.#stats.clear()
  }
}

export function createBm25Ranker() {
  const index = new LexicalIndex()
  return (records: readonly MemoryRecord[], request: RecallQuery) => index.rank(records, request)
}

export function rankBm25(records: readonly MemoryRecord[], request: RecallQuery) {
  return new LexicalIndex().rank(records, request)
}
