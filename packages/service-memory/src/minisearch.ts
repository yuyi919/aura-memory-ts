// @aura-source src/lexical.rs:L31-L75
// @aura-source src/lexical.rs:L109-L232
import MiniSearch from "minisearch"
import type { Hit, MemoryRecord, RecallQuery } from "./generated/memory.ts"
import { isVisible } from "./lexical.ts"

// Keep the host's Unicode tables and UTF-16 query order for the original adapter.
// @aura-source src/lexical.rs:L239-L244
const termPattern = /[\p{Alphabetic}\p{Number}_]+/gu
function tokenize(text: string): string[] {
  return Array.from(text.match(termPattern) ?? [], (word) => word.toLowerCase())
}

// ADR 0007 preserves MiniSearch's ID tie-breaker for comparison.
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
export function rankMiniSearch(
  records: readonly MemoryRecord[],
  request: RecallQuery,
): readonly Hit[] {
  if (!Number.isFinite(request.at)) return []
  const index = new MiniSearch<MemoryRecord>({
    fields: ["content"],
    tokenize: (text, field) => {
      const terms = tokenize(text)
      return field === undefined ? [...new Set(terms)].sort() : terms
    },
    processTerm: (term) => term,
  })
  const candidates = new Map<string, MemoryRecord>()
  for (const record of records) {
    if (!isVisible(record, request) || record.content.search(termPattern) < 0) continue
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
