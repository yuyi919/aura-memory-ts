import { expect, test } from "vite-plus/test"
import wordEvidence from "../../../fixtures/golden/phase-4/semantic-learning.json" with { type: "json" }
import { WordPairLearner, type SynonymPair } from "../src/index.ts"
import { compareUtf8, lowercase } from "../src/lexical.ts"
import { SynonymRing } from "../src/synonym.ts"

function pairOrder(a: SynonymPair, b: SynonymPair) {
  return compareUtf8(a.left, b.left) || compareUtf8(a.right, b.right)
}

for (const { name, input, expected } of wordEvidence.cases) {
  test("Rust word coactivation " + name, () => {
    const namespace = "samples"
    const { minCooccurrence, maxPairs, known, steps } = input
    const learner = new WordPairLearner({ namespace, minCooccurrence, maxPairs })
    const ring = new SynonymRing()
    const words = new Set<string>()
    const existing = [...known]
    function approve(pair: SynonymPair) {
      ring.addPair(pair.left, pair.right)
      words.add(lowercase(pair.left))
      words.add(lowercase(pair.right))
    }
    for (const pair of known) approve(pair)
    const report = steps.map(({ left, right }) => {
      learner.observe({ namespace, left, right })
      const { proposals, cycle, trackedPairs, limited } = learner.preview({
        namespace,
        known: existing,
      })
      expect(limited).toBe(false)
      for (const { pair } of proposals) {
        approve(pair)
        existing.push(pair)
      }
      const pairs: SynonymPair[] = []
      for (const word of words) {
        for (const neighbor of ring.get(word) ?? []) {
          if (compareUtf8(word, neighbor) < 0) pairs.push({ left: word, right: neighbor })
        }
      }
      return {
        cycle,
        tracked: trackedPairs,
        injected: proposals.length,
        size: ring.size,
        pairs: pairs.sort(pairOrder),
      }
    })
    expect(report).toStrictEqual(expected)
  })
}
