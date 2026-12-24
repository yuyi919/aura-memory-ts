// @aura-source src/context_capsule.rs:L292-L333
import type { Capsule, CapsuleEntry, Hit, MemoryRecord } from "./generated/memory.ts"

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
