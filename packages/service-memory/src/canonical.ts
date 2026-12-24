import { lowercase } from "./lexical.ts"

// @aura-source src/canonical.rs:L176-L220
// This is the whole replacement table. Combining marks and unlisted letters pass through.
const folds = new Map<string, string>()
for (const [base, variants] of Object.entries({
  a: "àáâãäåæÀÁÂÃÄÅÆ",
  c: "çÇ",
  e: "èéêëÈÉÊË",
  i: "ìíîïÌÍÎÏ",
  d: "ðÐ",
  n: "ñÑ",
  o: "òóôõöøÒÓÔÕÖØ",
  u: "ùúûüÙÚÛÜ",
  y: "ýÿÝ",
  t: "þÞ",
})) {
  for (const letter of variants) folds.set(letter, base)
}

export function stripDiacritics(text: string): string {
  return text.replace(/[À-ÿ]/gu, (letter) => folds.get(letter) ?? letter)
}

// @aura-source src/canonical.rs:L162-L169
export function incrementCount(count: bigint): bigint {
  return BigInt.asUintN(64, count + 1n)
}

// @aura-source src/canonical.rs:L27-L68
export class CanonicalProjector {
  private readonly mappings = new Map<string, string>()
  private hits = 0n
  private misses = 0n

  static empty() {
    return new CanonicalProjector()
  }

  static fromGroups(groups: readonly (readonly string[])[]) {
    const projector = CanonicalProjector.empty()
    for (const [first, ...aliases] of groups) {
      if (first === undefined || !aliases.length) continue
      const canonical = lowercase(first)
      for (const alias of aliases) {
        const key = lowercase(alias)
        if (key !== canonical) projector.mappings.set(key, canonical)
      }
    }
    return projector
  }

  // @aura-source src/canonical.rs:L70-L94
  static fromPairs(pairs: readonly (readonly [string, string])[]) {
    const projector = CanonicalProjector.empty()
    for (const [from, to] of pairs) projector.insert(from, to)
    return projector
  }

  merge(other: CanonicalProjector) {
    for (const [key, value] of other.mappings) {
      if (!this.mappings.has(key)) this.mappings.set(key, value)
    }
  }

  insert(from: string, to: string) {
    this.mappings.set(lowercase(from), lowercase(to))
  }

  // @aura-source src/canonical.rs:L114-L130
  get size() {
    return this.mappings.size
  }

  isEmpty() {
    return this.size === 0
  }

  stats(): readonly [hits: bigint, misses: bigint] {
    return [this.hits, this.misses]
  }

  // @aura-source src/canonical.rs:L132-L173
  // Fold only the lookup key. A miss retains the lowercase token with its accents.
  projectToken(token: string): string | undefined {
    return this.mappings.get(stripDiacritics(lowercase(token)))
  }

  project(text: string): string {
    if (!text || this.isEmpty()) return text
    const tokens = text.match(/\P{White_Space}+/gu) ?? []
    return tokens
      .map((token) => {
        const lower = lowercase(token)
        const canonical = this.mappings.get(stripDiacritics(lower))
        if (canonical !== undefined) {
          this.hits = incrementCount(this.hits)
          return canonical
        }
        this.misses = incrementCount(this.misses)
        return lower
      })
      .join(" ")
  }
}
