import { encodeUtf8 } from "@aura-memory/shared"
import { Schema } from "effect"
import { validId } from "./belief-input.ts"
import {
  SemanticLearningConfig,
  SemanticVocabulary,
  WordCoactivation,
  type SemanticLearningPreview,
  type SynonymProposal,
} from "./generated/memory.ts"
import { compareUtf8, lowercase } from "./lexical.ts"
import { dataFields, dataList, ownField } from "./list-input.ts"
import { hasText } from "./model.ts"
import { textOf } from "./semantic-words.ts"

// @aura-source src/semantic_learner.rs:L11-L28
// @aura-issue UP-120 (docs/references/upstream-issues.md#up-120)
const configOf = Schema.decodeUnknownSync(SemanticLearningConfig, { onExcessProperty: "error" })
const observationOf = Schema.decodeUnknownSync(WordCoactivation, { onExcessProperty: "error" })
const vocabularyOf = Schema.decodeUnknownSync(SemanticVocabulary, { onExcessProperty: "error" })
const limit = 10_000

// @aura-source src/semantic_learner.rs:L49-L60
function eligible(words: readonly string[]) {
  const keys = new Set<string>()
  for (const item of words) {
    const word = lowercase(textOf(item))
    if (hasText(word) && encodeUtf8(word).length > 2) keys.add(word)
  }
  return keys
}

function strongest(a: SynonymProposal, b: SynonymProposal) {
  return (
    b.observations - a.observations ||
    compareUtf8(a.pair.left, b.pair.left) ||
    compareUtf8(a.pair.right, b.pair.right)
  )
}

// @aura-source src/semantic_learner.rs:L30-L47
export class WordPairLearner {
  readonly #namespace: string
  readonly #minimum: number
  readonly #max: number
  readonly #counts = new Map<string, Map<string, number>>()
  #tracked = 0
  #cycle = 0n
  #limited = false
  #cutoff: SynonymProposal | undefined

  constructor(config: SemanticLearningConfig) {
    const fields = configOf(dataFields(config))
    this.#namespace = fields.namespace
    this.#minimum = ownField(fields, "minCooccurrence") ?? 3
    this.#max = ownField(fields, "maxPairs") ?? limit
    if (
      !validId(this.#namespace) ||
      !Number.isSafeInteger(this.#minimum) ||
      this.#minimum < 1 ||
      !Number.isSafeInteger(this.#max) ||
      this.#max < 0 ||
      this.#max > limit
    )
      throw new RangeError("Invalid word pair settings")
  }

  #check(namespace: string) {
    if (namespace !== this.#namespace) throw new TypeError("Mismatched word pair namespace")
  }

  #rank(minimum: number) {
    const rows: SynonymProposal[] = []
    for (const [left, neighbors] of this.#counts)
      for (const [right, observations] of neighbors)
        if (observations >= minimum) rows.push({ pair: { left, right }, observations })
    return rows.sort(strongest)
  }

  #put({ pair: { left, right }, observations }: SynonymProposal) {
    const neighbors = this.#counts.get(left) ?? new Map<string, number>()
    if (!neighbors.has(right)) this.#tracked++
    neighbors.set(right, observations)
    this.#counts.set(left, neighbors)
  }

  // @aura-source src/semantic_learner.rs:L50-L67
  // @aura-issue UP-118 (docs/references/upstream-issues.md#up-118)
  observe(input: WordCoactivation): void {
    const fields = dataFields(input)
    fields.left = dataList(fields.left)
    fields.right = dataList(fields.right)
    const row = observationOf(fields)
    this.#check(row.namespace)
    const a = eligible(row.left),
      b = eligible(row.right)
    if (a.size * b.size > limit) throw new RangeError("Too many word combinations")
    const changes: SynonymProposal[] = []
    for (const x of a)
      for (const y of b) {
        const order = compareUtf8(x, y)
        if (!order || (order > 0 && a.has(y) && b.has(x))) continue
        const left = order < 0 ? x : y
        const right = order < 0 ? y : x
        const observations = (this.#counts.get(left)?.get(right) ?? 0) + 1
        if (!Number.isSafeInteger(observations)) throw new RangeError("Unsafe word count")
        changes.push({ pair: { left, right }, observations })
      }
    if (this.#max === 0) {
      if (changes.length > 0) this.#limited = true
      return
    }
    for (const change of changes) {
      // Retained counts only grow. The last cutoff remains a lower bound.
      if (this.#cutoff && strongest(change, this.#cutoff) > 0) continue
      this.#put(change)
    }
    this.#trim()
  }

  // @aura-source src/semantic_learner.rs:L62-L66
  // @aura-issue UP-119 (docs/references/upstream-issues.md#up-119)
  #trim() {
    if (this.#tracked <= this.#max) return
    this.#limited = true
    const ranked = this.#rank(1)
    this.#cutoff = ranked[this.#max - 1]
    for (const {
      pair: { left, right },
    } of ranked.slice(this.#max)) {
      const neighbors = this.#counts.get(left)
      if (neighbors?.delete(right)) this.#tracked--
      if (!neighbors?.size) this.#counts.delete(left)
    }
  }

  // @aura-source src/semantic_learner.rs:L69-L87
  // @aura-issue UP-121 (docs/references/upstream-issues.md#up-121)
  preview(input: SemanticVocabulary): SemanticLearningPreview {
    const fields = dataFields(input)
    fields.known = dataList(fields.known).map(dataFields)
    const { namespace, known } = vocabularyOf(fields)
    this.#check(namespace)
    const occupied = new Set<string>()
    for (const { left, right } of known) {
      if (!hasText(left) || !hasText(right)) throw new TypeError("Invalid known pair")
      occupied.add(lowercase(left))
      occupied.add(lowercase(right))
    }
    const proposals: SynonymProposal[] = []
    for (const { pair, observations } of this.#rank(this.#minimum)) {
      const { left, right } = pair
      if (occupied.has(left) || occupied.has(right)) continue
      occupied.add(left)
      occupied.add(right)
      proposals.push(Object.freeze({ pair: Object.freeze(pair), observations }))
    }
    if (this.#cycle === 0xffff_ffff_ffff_ffffn) throw new RangeError("Word learning cycle overflow")
    this.#cycle++
    return Object.freeze({
      namespace,
      cycle: this.#cycle.toString(),
      trackedPairs: this.#tracked,
      limited: this.#limited,
      proposals: Object.freeze(proposals),
    })
  }
}
