import { lowercase } from "./lexical.ts"

// @aura-source src/synonym.rs:L10-L48
export class SynonymRing {
  private readonly ring = new Map<string, Set<string>>()

  addPair(a: string, b: string) {
    this.addGroup([a, b])
  }

  addGroup(words: readonly string[]) {
    if (words.length < 2) return
    const keys = words.map(lowercase)
    for (const [i, key] of keys.entries()) {
      const neighbors = this.ring.get(key) ?? new Set<string>()
      // Different positions can lowercase to the same word, creating a self-edge.
      for (const [j, other] of keys.entries()) {
        if (i !== j) neighbors.add(other)
      }
      this.ring.set(key, neighbors)
    }
  }

  get(word: string): ReadonlySet<string> | undefined {
    const neighbors = this.ring.get(lowercase(word))
    return neighbors && new Set(neighbors)
  }

  // @aura-source src/synonym.rs:L50-L67
  expand(text: string): string {
    const expanded: string[] = text.match(/\P{White_Space}+/gu) ?? []
    const originals = expanded.map(lowercase)
    const seen = new Set(originals)
    for (const key of originals) {
      // Iterate only the original words. Neighbor order belongs to this ring instance:
      // JS uses Set insertion order and Rust HashSet order varies across instances.
      const neighbors = this.ring.get(key)
      if (!neighbors) continue
      for (const synonym of neighbors) {
        if (seen.has(synonym)) continue
        seen.add(synonym)
        expanded.push(synonym)
      }
    }
    return expanded.join(" ")
  }

  // @aura-source src/synonym.rs:L97-L110
  get size() {
    return this.ring.size
  }

  isEmpty() {
    return this.size === 0
  }

  contains(word: string) {
    return this.ring.has(lowercase(word))
  }
}
