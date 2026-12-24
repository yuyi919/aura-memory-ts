// @aura-source src/lexical.rs:L31-L75
// @aura-source src/lexical.rs:L109-L232
// @aura-source src/context_capsule.rs:L292-L333
import MiniSearch from "minisearch"
import type { Capsule, CapsuleEntry, Hit, MemoryRecord, RecallQuery } from "./generated/memory.ts"

// @aura-source src/lexical.rs:L239-L244
const terms = /[\p{Alphabetic}\p{Number}_]+/gu

// MiniSearch supplies the field only when indexing. Keep repeated terms in documents.
// @aura-source src/lexical.rs:L134-L141
// @aura-source src/lexical.rs:L239-L244
function tokenize(text: string, field?: string): string[] {
  const tokens = Array.from(text.match(terms) ?? [], (word) => word.toLowerCase())
  return field === undefined ? [...new Set(tokens)].sort() : tokens
}

// @aura-source src/lexical.rs:L218-L231
function compareHits(left: Hit, right: Hit): number {
  if (left.score !== right.score) return right.score - left.score
  const a = left.record.id
  const b = right.record.id
  return a < b ? -1 : a > b ? 1 : 0
}

// @aura-source src/record.rs:L286-L303
// @aura-source src/lexical.rs:L31-L75
// @aura-source src/lexical.rs:L109-L232
export function rank(records: readonly MemoryRecord[], request: RecallQuery): readonly Hit[] {
  if (!Number.isFinite(request.at)) return []
  const index = new MiniSearch<MemoryRecord>({
    fields: ["content"],
    tokenize,
    processTerm: (term) => term,
  })
  const candidates = new Map<string, MemoryRecord>()
  for (const record of records) {
    if (record.namespace !== request.namespace) continue
    const { validFrom, validUntil } = record
    if (validFrom !== undefined && (!Number.isFinite(validFrom) || request.at < validFrom)) continue
    if (validUntil !== undefined && (!Number.isFinite(validUntil) || request.at >= validUntil))
      continue
    if (record.content.search(terms) < 0) continue
    index.add(record)
    candidates.set(record.id, record)
  }

  const hits: Hit[] = []
  for (const result of index.search(request.query)) {
    const id: unknown = result.id
    const record = typeof id === "string" ? candidates.get(id) : undefined
    if (!record) throw new Error("MiniSearch returned an unknown record ID")
    if (!Number.isFinite(result.score)) throw new Error("MiniSearch returned an invalid score")
    hits.push({ record, score: result.score })
  }
  return hits.sort(compareHits).slice(0, request.limit)
}

// @aura-source src/context_capsule.rs:L17-L17
const entryOverhead = 16
// @aura-source src/context_capsule.rs:L18-L18
const minimumContentTokens = 8

// @aura-source src/context_capsule.rs:L568-L570
// @aura-source src/context_capsule.rs:L580-L589
function fitEntry(record: MemoryRecord, contentTokens: number): CapsuleEntry {
  const maxScalars = contentTokens * 4
  let count = 0
  let end = 0
  let truncated = false
  for (const scalar of record.content) {
    if (count === maxScalars) {
      truncated = true
      break
    }
    count++
    // Reserve the last scalar for the ellipsis only if the original does not fit.
    if (count < maxScalars) end += scalar.length
  }
  return {
    id: record.id,
    content: truncated ? record.content.slice(0, end) + "…" : record.content,
    estimatedTokens: entryOverhead + Math.max(1, Math.ceil(count / 4)),
    truncated,
  }
}

// @aura-source src/context_capsule.rs:L19-L19
// @aura-source src/context_capsule.rs:L249-L258
// @aura-source src/context_capsule.rs:L292-L333
export function pack(hits: readonly Hit[], namespace: string, tokenBudget: number): Capsule {
  if (!Number.isInteger(tokenBudget) || tokenBudget < 1 || tokenBudget > 32_768) {
    throw new RangeError("Token budget must be an integer from 1 to 32768")
  }
  if (hits.some(({ record }) => record.namespace !== namespace)) {
    throw new Error("Unexpected namespace in recall results")
  }
  let remaining = tokenBudget
  const entries: CapsuleEntry[] = []
  for (const { record } of hits) {
    if (remaining <= entryOverhead + minimumContentTokens) break
    const entry = fitEntry(record, remaining - entryOverhead)
    if (!entry.content.trim()) continue
    entries.push(entry)
    remaining -= entry.estimatedTokens
  }
  return {
    namespace,
    tokenBudget,
    estimatedTokens: tokenBudget - remaining,
    omittedCount: hits.length - entries.length,
    entries,
  }
}
