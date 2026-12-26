import { Schema } from "effect"
import { validId } from "./belief-input.ts"
import {
  LearnedMapSettings,
  LearnedMapSnapshot,
  LearnedSeedBatch,
  type LearnedEntry,
  type LearnedPair,
} from "./generated/memory.ts"
import { compareUtf8, lowercase } from "./lexical.ts"
import { dataFields, dataList, ownField } from "./list-input.ts"
import { cycleValue } from "./maintenance-lifecycle.ts"
import { textOf } from "./semantic-words.ts"

const decodeSettings = Schema.decodeUnknownSync(LearnedMapSettings, { onExcessProperty: "error" })
const decodeSnapshot = Schema.decodeUnknownSync(LearnedMapSnapshot, { onExcessProperty: "error" })
const decodeBatch = Schema.decodeUnknownSync(LearnedSeedBatch, { onExcessProperty: "error" })

// @aura-source src/learner.rs:L294-L302
// @aura-issue UP-122 (docs/references/upstream-issues.md#up-122)
const terms = /[^\p{White_Space}\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]+/gu

export function learnedWords(text: string) {
  return text.matchAll(terms)
}

// @aura-source src/learner.rs:L463-L469
// @aura-issue UP-123 (docs/references/upstream-issues.md#up-123)
function normalized(word: string) {
  if (!validId(word) || word.match(terms)?.[0] !== word)
    throw new TypeError("Expected one complete learned token")
  return lowercase(word)
}

// @aura-source src/learner.rs:L471-L481
const seedConfidence = Math.fround(0.8)

// @aura-source src/learner.rs:L769-L839
function checkEvidence(entry: LearnedEntry, cycles: bigint, lastCycle: number) {
  const { source, confidence, observations, discoveredAt, lastConfirmed } = entry
  if (observations === 1 && discoveredAt !== lastConfirmed)
    throw new RangeError("Inconsistent first observation")
  if (source === "seed") {
    if (Math.fround(confidence) !== seedConfidence || observations !== 1)
      throw new RangeError("Inconsistent seed evidence")
    return
  }
  const max = cycles + (source === "multi_source" ? 1n : 0n)
  const seen = BigInt(observations)
  if (
    cycles === 0n ||
    seen > max ||
    discoveredAt > lastConfirmed ||
    lastConfirmed > lastCycle ||
    ((seen === max || cycles === 1n) && lastConfirmed !== lastCycle)
  )
    throw new RangeError("Inconsistent learned history")
}

// @aura-source src/learner.rs:L101-L159
function loadSnapshot(input: LearnedMapSnapshot) {
  const data = dataFields(input)
  data.entries = dataList(data.entries).map(dataFields)
  const snapshot = decodeSnapshot(data)
  const cycles = cycleValue(snapshot.totalCycles)
  if (cycles === 0n && snapshot.lastCycle !== 0)
    throw new RangeError("Unexpected learning time before first cycle")
  for (const entry of snapshot.entries) {
    const { token, canonical } = entry
    if (normalized(token) !== token || normalized(canonical) !== canonical || token === canonical)
      throw new TypeError("Expected distinct normalized map tokens")
    checkEvidence(entry, cycles, snapshot.lastCycle)
  }
  return snapshot
}

// @aura-source src/learner.rs:L80-L94
// @aura-source src/learner.rs:L384-L402
export class LearnedCanonicalMap {
  readonly #namespace: string
  readonly #min: number
  readonly #max: number
  readonly #entries = new Map<string, LearnedEntry>()
  readonly #lastCycle: number
  readonly #totalCycles: string
  #latest: number

  constructor(settings: LearnedMapSettings, previous?: LearnedMapSnapshot) {
    const config = decodeSettings(dataFields(settings))
    this.#namespace = config.namespace
    if (!validId(this.#namespace)) throw new TypeError("Expected a learned map namespace")
    this.#min = Math.fround(ownField(config, "minConfidence") ?? 0.3)
    this.#max = ownField(config, "maxLearnedPairs") ?? 50_000
    const snapshot = previous === undefined ? undefined : loadSnapshot(previous)
    this.#lastCycle = snapshot?.lastCycle ?? 0
    this.#totalCycles = snapshot?.totalCycles ?? "0"
    this.#latest = this.#lastCycle
    if (snapshot) {
      this.#check(snapshot.namespace)
      if (snapshot.entries.length > this.#max) throw new RangeError("Too many learned entries")
      for (const row of snapshot.entries) {
        if (this.#entries.has(row.token)) throw new TypeError("Duplicate learned entry")
        this.#latest = Math.max(this.#latest, row.lastConfirmed)
        this.#entries.set(
          row.token,
          Object.freeze({ ...row, confidence: Math.fround(row.confidence) }),
        )
      }
    }
  }

  #check(namespace: string) {
    if (namespace !== this.#namespace) throw new TypeError("Mismatched learned map namespace")
  }

  // @aura-source src/learner.rs:L456-L490
  // @aura-issue UP-125 (docs/references/upstream-issues.md#up-125)
  seed(input: LearnedSeedBatch): number {
    const data = dataFields(input)
    data.pairs = dataList(data.pairs).map(dataFields)
    const { namespace, at, pairs } = decodeBatch(data)
    this.#check(namespace)
    if (at < this.#latest) throw new RangeError("Cannot backdate seeds")
    const staged = new Map<string, LearnedEntry>()
    for (const pair of pairs) {
      const token = normalized(pair.token),
        canonical = normalized(pair.canonical)
      if (token === canonical || this.#entries.has(token) || staged.has(token)) continue
      if (this.#entries.size + staged.size >= this.#max) throw new RangeError("Too many seeds")
      staged.set(
        token,
        Object.freeze({
          token,
          canonical,
          source: "seed",
          confidence: seedConfidence,
          observations: 1,
          discoveredAt: at,
          lastConfirmed: at,
        }),
      )
    }
    for (const [token, entry] of staged) this.#entries.set(token, entry)
    if (staged.size) this.#latest = at
    return staged.size
  }

  // @aura-source src/learner.rs:L202-L209
  // @aura-source src/learner.rs:L448-L454
  lookup(namespace: string, token: string): string | null {
    this.#check(namespace)
    return this.#resolve(textOf(token))
  }

  #resolve(token: string) {
    const row = this.#entries.get(token)
    return row && row.confidence >= this.#min ? row.canonical : null
  }

  // @aura-source src/learner.rs:L404-L421
  // @aura-issue UP-124 (docs/references/upstream-issues.md#up-124)
  project(namespace: string, text: string): string {
    this.#check(namespace)
    const original = textOf(text)
    if (!this.#entries.size) return original
    let extra = 0
    return lowercase(original).replace(terms, (word) => {
      const alias = this.#resolve(word)
      if (alias === null) return word
      extra += Math.max(0, alias.length - word.length)
      if (extra > 1_048_576) throw new RangeError("Learned projection expansion exceeded")
      return alias
    })
  }

  #ordered() {
    return Array.from(this.#entries.values()).sort((a, b) => compareUtf8(a.token, b.token))
  }

  // @aura-source src/learner.rs:L211-L227
  // @aura-source src/learner.rs:L423-L446
  projection(namespace: string): readonly LearnedPair[] {
    this.#check(namespace)
    return Object.freeze(
      this.#ordered()
        .filter((entry) => entry.confidence >= this.#min)
        .map(({ token, canonical }) => Object.freeze({ token, canonical })),
    )
  }

  // @aura-source src/learner.rs:L140-L159
  snapshot(namespace: string): LearnedMapSnapshot {
    this.#check(namespace)
    return Object.freeze({
      namespace,
      version: 1,
      lastCycle: this.#lastCycle,
      totalCycles: this.#totalCycles,
      entries: Object.freeze(this.#ordered()),
    })
  }
}
