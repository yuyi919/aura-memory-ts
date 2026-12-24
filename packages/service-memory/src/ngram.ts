import { encodeUtf8 } from "@aura-memory/shared"
import { termPattern } from "./generated/lexical-unicode.ts"
import { coefficients } from "./generated/minhash.ts"
import { compareUtf8, lowercase } from "./lexical.ts"
import { tieKey, xxh3 } from "./tie-key.ts"

// @aura-source src/ngram.rs:L58-L86
export function shingles(text: string): number[] {
  // The lexical alphabet adds '_'. Here even an underscore separates two words.
  const words = lowercase(text).replaceAll("_", " ").match(termPattern)
  if (!words) return []
  const bytes = encodeUtf8(words.join(" "))
  const hashes = new Set<number>()
  for (let start = 0; start < Math.max(1, bytes.length - 2); start++) {
    hashes.add(Number(xxh3(bytes.subarray(start, start + 3)) & 0x7fff_ffffn))
  }
  return [...hashes].sort((a, b) => a - b)
}

// @aura-source src/ngram.rs:L10-L14
// @aura-source src/ngram.rs:L34-L44
// @aura-source src/ngram.rs:L98-L113
const prime = 2_147_483_647n

export function minhash(hashes: readonly number[]): Uint32Array {
  if (hashes.length === 0) return new Uint32Array()
  const values = hashes.map(BigInt)
  // a, b and x are at most 31 bits. a*x+b fits in u64 but not in an exact JS number.
  return Uint32Array.from(coefficients, ([a, b]) => {
    let minimum = prime
    for (const x of values) {
      const value = BigInt.asUintN(64, a * x + b) % prime
      if (value < minimum) minimum = value
    }
    return Number(minimum)
  })
}

type Entry = { signature: Uint32Array; key: bigint }

// @aura-source src/ngram.rs:L17-L55
// Each hash position votes separately, including when two positions have the same value.
export class NgramIndex {
  private readonly entries = new Map<string, Entry>()
  private readonly buckets = coefficients.map(() => new Map<number, Set<string>>())

  get size() {
    return this.entries.size
  }

  // @aura-source src/ngram.rs:L116-L149
  add(id: string, text: string) {
    if (this.entries.has(id)) throw new Error("duplicate n-gram document ID")
    const signature = minhash(shingles(text))
    if (!signature.length) return
    this.entries.set(id, { signature, key: tieKey(text) })
    this.buckets.forEach((bucket, index) => {
      const value = signature[index]
      if (value === undefined) throw new Error("missing signature component")
      const ids = bucket.get(value) ?? new Set<string>()
      ids.add(id)
      bucket.set(value, ids)
    })
  }

  remove(id: string) {
    const entry = this.entries.get(id)
    if (!entry) return
    this.entries.delete(id)
    entry.signature.forEach((value, index) => {
      const bucket = this.buckets[index]
      const ids = bucket?.get(value)
      if (ids?.delete(id) && !ids.size) bucket?.delete(value)
    })
  }

  // @aura-source src/ngram.rs:L151-L190
  search(text: string, limit: number) {
    if (limit <= 0 || !this.entries.size) return []
    const counts = new Map<string, number>()
    minhash(shingles(text)).forEach((value, index) => {
      const matches = this.buckets[index]?.get(value)
      if (matches) for (const id of matches) counts.set(id, (counts.get(id) ?? 0) + 1)
    })
    const ranked = Array.from(counts, ([id, votes]) => {
      const entry = this.entries.get(id)
      if (!entry) throw new Error("missing n-gram document")
      return { id, score: votes / coefficients.length, key: entry.key }
    })
    return ranked
      .sort((left, right) => {
        if (left.score !== right.score) return right.score - left.score
        if (left.key !== right.key) return left.key < right.key ? -1 : 1
        return compareUtf8(left.id, right.id)
      })
      .slice(0, limit)
      .map(({ id, score }) => ({ id, score }))
  }

  // @aura-source src/ngram.rs:L192-L209
  similarity(left: string, right: string) {
    const a = this.entries.get(left)
    const b = this.entries.get(right)
    if (!a || !b) return 0
    const matches = a.signature.reduce(
      (count, value, i) => count + Number(value === b.signature[i]),
      0,
    )
    return matches / coefficients.length
  }
}
