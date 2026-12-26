import { consolidationThreshold } from "./consolidation.ts"
import { coefficients } from "./generated/minhash.ts"
import { minhash, shingles } from "./ngram.ts"

// @aura-source src/ngram.rs:L10-L14
// @aura-source src/consolidation.rs:L12-L16
const width = coefficients.length
const tolerated = width - Math.ceil(consolidationThreshold * width)
type Group = { signature: Uint32Array; size: number }

// @aura-source src/ngram.rs:L192-L208
function matches(a: Uint32Array, b: Uint32Array) {
  let differences = 0
  for (let i = 0; i < width; i++) {
    if (a[i] !== b[i] && ++differences > tolerated) return false
  }
  return true
}

function columnsOf(groups: readonly Group[]) {
  return Array.from({ length: width }, (_, index) => {
    const frequency = new Map<number, number>()
    for (const { signature } of groups) {
      const value = signature[index]
      if (value === undefined) throw new RangeError("Expected a complete maintenance signature")
      frequency.set(value, (frequency.get(value) ?? 0) + 1)
    }
    return { index, frequency, postings: new Map<number, Group[]>() }
  }).filter((column) => column.frequency.size > 1)
}

function prefix(group: Group, columns: ReturnType<typeof columnsOf>) {
  // The first shared (position, value) in this global order has at most 19
  // preceding mismatches in either signature, so both prefixes contain it.
  return columns
    .map(({ index, frequency, postings }) => {
      const value = group.signature[index]
      if (value === undefined) throw new RangeError("Missing maintenance signature column")
      return { index, value, count: frequency.get(value) ?? 0, postings }
    })
    .sort((a, b) => a.count - b.count || a.index - b.index)
    .slice(0, tolerated + 1)
}

// @aura-source src/ngram.rs:L211-L238
// @aura-issue UP-140 (docs/references/upstream-issues.md#up-140)
export function countSignaturePairs(groups: readonly Group[], remaining: number) {
  if (!groups.length) return 0
  const columns = columnsOf(groups)
  if (columns.length <= tolerated) {
    const size = groups.reduce((n, g) => n + g.size, 0)
    return (size * (size - 1)) / 2
  }
  let checked = 0
  for (const group of groups) {
    checked += (group.size * (group.size - 1)) / 2
    const seen = new Set<Group>()
    for (const { value, count, postings } of prefix(group, columns)) {
      if (count === 1) continue
      const bucket = postings.get(value) ?? []
      for (const other of bucket) {
        if (seen.has(other)) continue
        if (--remaining < 0)
          throw new RangeError("Too many distinct overlapping maintenance signatures")
        seen.add(other)
        if (matches(group.signature, other.signature)) checked += group.size * other.size
      }
      bucket.push(group)
      postings.set(value, bucket)
    }
  }
  return checked
}

// @aura-source src/ngram.rs:L116-L134
// @aura-source src/consolidation.rs:L37-L51
export function maintenancePairs(texts: Iterable<string>) {
  const frequency = new Map<string, number>()
  for (const text of texts) frequency.set(text, (frequency.get(text) ?? 0) + 1)
  const groups = new Map<string, Group>()
  const indexed = new Set<string>()
  for (const [text, size] of frequency) {
    const signature = minhash(shingles(text))
    if (!signature.length) continue
    indexed.add(text)
    const key = signature.join(",")
    const existing = groups.get(key)
    if (existing) existing.size += size
    else groups.set(key, { signature, size })
  }
  const checked = countSignaturePairs([...groups.values()], Math.max(2 ** 22, groups.size * 256))
  if (!Number.isSafeInteger(checked))
    throw new RangeError("Maintenance pair count exceeds safe integer")
  return { checked, indexed }
}
