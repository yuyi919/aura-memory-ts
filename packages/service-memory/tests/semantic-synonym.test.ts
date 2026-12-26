import truth from "../../../fixtures/golden/phase-4/semantic-synonym.json" with { type: "json" }
import { expect, test } from "vite-plus/test"
import { SemanticSynonyms } from "../src/index.ts"

test("every Rust default word and all ordered direct synonyms", () => {
  const lexicon = new SemanticSynonyms()
  expect(lexicon.size).toBe(316)
  const entries = lexicon.words().map((word) => ({ word, synonyms: lexicon.getSynonyms(word) }))
  expect(entries).toStrictEqual(truth.entries)
  expect(entries.flatMap((entry) => entry.synonyms)).toHaveLength(818)
  for (const { word, synonyms } of entries)
    for (const peer of synonyms) {
      expect(lexicon.areSynonyms(word, peer)).toBe(true)
      expect(lexicon.areSynonyms(peer, word)).toBe(true)
    }
})

for (const { name, input, expected } of truth.cases) {
  test("Rust semantic synonyms — " + name, () => {
    const words = input.defaults ? new SemanticSynonyms() : new SemanticSynonyms([])
    for (const group of input.groups) words.addGroup(group)
    for (const [left, right] of input.pairs) {
      if (left === undefined || right === undefined) throw new Error("Incomplete synonym pair")
      words.addPair(left, right)
    }
    expect({
      expanded: words.expandText(input.text, input.limit),
      synonyms: words.getSynonyms(input.left),
      related: words.areSynonyms(input.left, input.right),
      size: words.size,
      empty: words.isEmpty(),
    }).toStrictEqual(expected)
  })
}
