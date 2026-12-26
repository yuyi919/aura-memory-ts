import { Effect } from "effect"
import { expect, test } from "vite-plus/test"
import aliases from "../../../fixtures/golden/phase-4/semantic-synonym.json" with { type: "json" }
import links from "../../../fixtures/golden/phase-4/semantic-hierarchy.json" with { type: "json" }
import { SemanticEnhancer } from "../src/index.ts"

const neighbors = new Map(aliases.entries.map((row) => [row.word, row.synonyms]))
const parents = new Map(links.entries.map((row) => [row.word, row.parents]))
const vocabulary = new Set([...neighbors.keys(), ...parents.keys()])

for (const depth of [0, 1, 2, 3, 4, 8]) {
  test("default synonym and ancestor union across all headwords at depth " + depth, () => {
    expect(vocabulary.size).toBe(412)
    for (const limit of [0, 1, 2, 5]) {
      const engine = new SemanticEnhancer({
        maxConceptDepth: depth,
        maxSynonymsPerWord: limit,
        resolveTemporal: false,
      })
      for (const headword of vocabulary) {
        const roots = headword.split(" ")
        let reached = new Set(roots)
        for (let hop = 0; hop < depth; hop++) {
          const next = new Set(reached)
          for (const word of reached) for (const node of parents.get(word) ?? []) next.add(node)
          reached = next
        }
        const direct = roots.flatMap((term) => (neighbors.get(term) ?? []).slice(0, limit))
        const expected = new Set([...direct, ...reached])
        for (const word of roots) expected.delete(word)
        const text = headword + " " + headword.toUpperCase()
        const actual = Effect.runSync(engine.expandQuery(text))
        expect(new Set(actual.additions), text).toStrictEqual(expected)
        expect(actual.additions, text).toHaveLength(expected.size)
        expect(actual.additions.slice(0, direct.length), text).toStrictEqual(direct)
        expect(actual.text).toBe([text, ...actual.additions].join(" "))
      }
    }
  })
}
