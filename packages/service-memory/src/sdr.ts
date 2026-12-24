// @aura-source src/sdr.rs:L14-L87
import { lowercase } from "./lexical.ts"
import { tieKey } from "./tie-key.ts"

interface QuerySdr {
  readonly general: Uint16Array
  readonly protected: Uint16Array
  readonly all: Uint16Array
}

// @aura-source src/sdr.rs:L149-L158
function sampleRank(hash: bigint): bigint {
  const a = BigInt.asUintN(64, (hash ^ (hash >> 30n)) * 0xbf58476d1ce4e5b9n)
  const b = BigInt.asUintN(64, (a ^ (a >> 27n)) * 0x94d049bb133111ebn)
  return b ^ (b >> 31n)
}

// @aura-source src/sdr.rs:L293-L492
function scalars(text: string): string[] {
  // Rust trims White_Space, including U+0085 and excluding U+FEFF. All are BMP.
  let start = 0
  let end = text.length
  while (start < end && /\p{White_Space}/u.test(text.charAt(start))) start++
  while (end > start && /\p{White_Space}/u.test(text.charAt(end - 1))) end--
  return Array.from(lowercase(text.slice(start, end)))
}

function hashes(chars: readonly string[], push: (hash: bigint) => void): void {
  if (chars.length === 0) return
  for (let i = 0; i + 4 <= chars.length; i++) {
    const gram = chars.slice(i, i + 4).join("")
    let seed = tieKey(gram)
    if (/[0-9]/.test(gram)) {
      seed ^= 0x1234567812345678n
      seed = BigInt.asUintN(64, (seed >> 3n) | (seed << 61n))
    }
    for (let k = 0n; k < 20n; k++) {
      push(BigInt.asUintN(64, seed + BigInt.asUintN(64, k * 9999n)))
    }
  }
  // A one- or two-scalar input gets two bits without the trigram digit rotation.
  for (let i = 0; i < Math.max(1, chars.length - 2); i++) {
    const gram = chars.slice(i, i + 3).join("")
    let seed = tieKey(gram)
    if (chars.length >= 3 && /[0-9]/.test(gram)) {
      seed ^= 0x5f3759df5f3759dfn
      seed = BigInt.asUintN(64, (seed << 7n) | (seed >> 57n))
    }
    push(seed)
    push(BigInt.asUintN(64, seed + 1337n))
  }
  for (let i = 0; i + 2 <= chars.length; i++) push(tieKey(chars.slice(i, i + 2).join("")))
}

// @aura-source src/sdr.rs:L160-L212
function encodeZone(chars: readonly string[], start: number, size: number): Uint16Array {
  const width = BigInt(size)
  const cap = size / 8
  const n = chars.length
  const estimated = n < 4 ? n * 3 : (n - 3) * 20 + (n - 2) * 2 + (n - 1)
  const bits = new Set<number>()
  if (estimated <= cap) {
    hashes(chars, (hash) => bits.add(start + Number(hash % width)))
  } else {
    // SplitMix64 is a permutation. Equal ranks imply equal hashes, so dedup
    // by rank before truncating, then by position only after truncating.
    let ranked = new Map<bigint, number>()
    let cutoff = 1n << 64n
    function prune(): void {
      const lowest = [...ranked].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).slice(0, cap)
      ranked = new Map(lowest)
      cutoff = lowest.at(-1)?.[0] ?? cutoff
    }
    hashes(chars, (hash) => {
      const rank = sampleRank(hash)
      if (rank >= cutoff) return
      ranked.set(rank, start + Number(hash % width))
      // Once cap lower ranks exist, future grams cannot rescue a discarded rank.
      if (ranked.size >= cap * 2) prune()
    })
    if (ranked.size > cap) prune()
    for (const position of ranked.values()) bits.add(position)
  }
  return Uint16Array.from(bits).sort()
}

// @aura-source src/sdr.rs:L217-L245
export function tanimoto(a: Uint16Array, b: Uint16Array): number {
  let i = 0
  let j = 0
  let intersection = 0
  while (i < a.length && j < b.length) {
    const left = a[i]
    const right = b[j]
    if (left === undefined || right === undefined) break
    if (left < right) i++
    else if (left > right) j++
    else {
      intersection++
      i++
      j++
    }
  }
  const union = a.length + b.length - intersection
  return union === 0 ? 0 : Math.fround(intersection / union)
}

// @aura-source src/sdr.rs:L101-L147
// @aura-source src/sdr.rs:L247-L276
export class SdrEncoder {
  readonly #boundary: number

  constructor(mode: "full" | "lite" = "full") {
    this.#boundary = mode === "lite" ? 1024 : 4096
  }

  encode(text: string, protectedZone = false): Uint16Array {
    return this.#encode(scalars(text), protectedZone)
  }

  #encode(chars: readonly string[], protectedZone: boolean): Uint16Array {
    return protectedZone
      ? encodeZone(chars, 0, this.#boundary)
      : encodeZone(chars, this.#boundary, 15 * this.#boundary)
  }

  query(text: string): QuerySdr {
    const chars = scalars(text)
    const identity = this.#encode(chars, true)
    const general = this.#encode(chars, false)
    const all = new Uint16Array(identity.length + general.length)
    all.set(identity)
    all.set(general, identity.length)
    return { general, protected: identity, all }
  }

  similarity(query: QuerySdr, record: Uint16Array): number {
    const first = record[0]
    return tanimoto(
      first !== undefined && first < this.#boundary ? query.protected : query.general,
      record,
    )
  }
}
