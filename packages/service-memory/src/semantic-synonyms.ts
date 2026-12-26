// @aura-source src/semantic/synonym.rs:L13-L40
import { compareUtf8, lowercase } from "./lexical.ts"
import { dataList } from "./list-input.ts"
import { defaultSynonymGroups } from "./semantic-lexicon.ts"
import { expandWords, member, textOf } from "./semantic-words.ts"

function checkLimit(limit: number) {
  if (!Number.isSafeInteger(limit) || limit < 0)
    throw new RangeError("Invalid per-word synonym limit")
}

export class SemanticSynonyms {
  readonly #memberships = new Map<string, string[][]>()
  readonly #registered = new Set<string>()

  constructor(groups: readonly (readonly string[])[] = defaultSynonymGroups()) {
    for (const group of dataList(groups)) this.#register(group)
  }

  // @aura-source src/semantic/synonym.rs:L156-L180
  // @aura-issue UP-033 (docs/references/upstream-issues.md#up-033)
  #register(group: unknown) {
    const keys = [...new Set(dataList(group).map(member))]
    if (!keys.length) return
    const identity = JSON.stringify(keys.toSorted(compareUtf8))
    if (this.#registered.has(identity)) return
    this.#registered.add(identity)
    // One shared list per group avoids building a quadratic clique of pairs.
    for (const key of keys) {
      const groups = this.#memberships.get(key)
      if (groups) groups.push(keys)
      else this.#memberships.set(key, [keys])
    }
  }

  addGroup(words: readonly string[]) {
    this.#register(words)
  }

  addPair(left: string, right: string) {
    this.#register([left, right])
  }

  // @aura-source src/semantic/synonym.rs:L182-L189
  *#neighbors(key: string, limit = Infinity) {
    const seen = new Set([key])
    for (const group of this.#memberships.get(key) ?? []) {
      for (const peer of group) {
        if (seen.has(peer)) continue
        seen.add(peer)
        yield peer
        if (seen.size - 1 === limit) return
      }
    }
  }

  getSynonyms(word: string): readonly string[] {
    return [...this.#neighbors(lowercase(textOf(word)))]
  }

  // @aura-source src/semantic/synonym.rs:L190-L213
  takeSynonyms(word: string, limit: number): readonly string[] {
    checkLimit(limit)
    const value = textOf(word)
    return limit === 0 ? [] : [...this.#neighbors(lowercase(value), limit)]
  }

  expandText(text: string, maxPerWord: number) {
    checkLimit(maxPerWord)
    if (maxPerWord === 0) return expandWords(text)
    return expandWords(text, (key) => this.#neighbors(key, maxPerWord))
  }

  // @aura-source src/semantic/synonym.rs:L215-L228
  areSynonyms(left: string, right: string) {
    const a = lowercase(textOf(left))
    const b = lowercase(textOf(right))
    if (a === b) return true
    return this.#memberships.get(a)?.some((group) => group.includes(b)) ?? false
  }

  // @aura-source src/semantic/synonym.rs:L230-L244
  get size() {
    return this.#memberships.size
  }

  isEmpty() {
    return this.size === 0
  }

  words(): readonly string[] {
    return [...this.#memberships.keys()].sort(compareUtf8)
  }
}
