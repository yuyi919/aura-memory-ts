// @aura-source src/semantic/mod.rs:L24-L74
import { Effect, Schema } from "effect"
import { captureFields } from "./belief-input.ts"
import { SemanticConfig, type SemanticExpansion } from "./generated/memory.ts"
import { lowercase } from "./lexical.ts"
import { InputError } from "./model.ts"
import { ConceptHierarchy } from "./semantic-hierarchy.ts"
import { SemanticSynonyms } from "./semantic-synonyms.ts"
import { resolveTemporal, validUtcOffset } from "./semantic-temporal.ts"
import { textOf, trimWords } from "./semantic-words.ts"

const decode = Schema.decodeUnknownSync(SemanticConfig, { onExcessProperty: "error" })
const defaults = {
  expandSynonyms: true,
  useConcepts: true,
  resolveTemporal: true,
  maxConceptDepth: 3,
  maxSynonymsPerWord: 5,
} satisfies Required<SemanticConfig>

export class SemanticEnhancer {
  readonly #config: Required<SemanticConfig>
  readonly #synonyms: SemanticSynonyms
  readonly #concepts: ConceptHierarchy

  constructor(options: SemanticConfig = {}) {
    const prototype: unknown = Object.getPrototypeOf(options)
    if (prototype !== Object.prototype && prototype !== null)
      throw new TypeError("Expected a plain semantic configuration")
    const supplied = decode(captureFields(options, { optional: Object.keys(defaults) }))
    this.#config = Object.freeze({ ...defaults, ...supplied })
    this.#synonyms = new SemanticSynonyms()
    this.#concepts = new ConceptHierarchy()
  }

  // @aura-source src/semantic/mod.rs:L120-L149
  get config() {
    return this.#config
  }

  get synonyms() {
    return this.#synonyms
  }

  get concepts() {
    return this.#concepts
  }

  // @aura-source src/semantic/mod.rs:L78-L118
  expandQuery(text: string, offsetMinutes = 0): Effect.Effect<SemanticExpansion, InputError> {
    if (!validUtcOffset(offsetMinutes))
      return Effect.fail(new InputError({ reason: "Expected a valid UTC offset" }))
    const query = this.#config.resolveTemporal
      ? Effect.map(resolveTemporal(text, offsetMinutes), (value) => value.resolved)
      : Effect.try({
          try: () => textOf(text),
          catch: () => new InputError({ reason: "Expected Unicode text" }),
        })
    return Effect.map(query, (resolved) => {
      const base = trimWords(resolved)
      const additions = this.#additions(base)
      return { resolved, additions, text: additions.length ? [base, ...additions].join(" ") : base }
    })
  }

  // @aura-issue UP-036 (docs/references/upstream-issues.md#up-036)
  #additions(base: string) {
    const { expandSynonyms, useConcepts, maxSynonymsPerWord, maxConceptDepth } = this.#config
    const aliases = expandSynonyms && maxSynonymsPerWord > 0
    const ancestors = useConcepts && maxConceptDepth > 0
    if (!base || (!aliases && !ancestors)) return []
    const words = base.split(/\p{White_Space}+/u).map(lowercase)
    const roots = new Set(words)
    const additions = new Set<string>()
    let original: string | undefined
    function append(labels: readonly string[]) {
      for (const label of labels) {
        const term = trimWords(label).replace(/\p{White_Space}+/gu, " ")
        if (roots.has(term) || additions.has(term)) continue
        if (term.includes(" ")) {
          original ??= " " + words.join(" ") + " "
          if (original.includes(" " + term + " ")) continue
        }
        additions.add(term)
      }
    }
    if (aliases)
      for (const key of roots) append(this.#synonyms.takeSynonyms(key, maxSynonymsPerWord))
    if (ancestors)
      for (const key of roots) append(this.#concepts.getAncestors(key, maxConceptDepth))
    return [...additions]
  }
}
