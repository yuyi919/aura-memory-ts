import { expect, test } from "vite-plus/test"
import cycleGolden from "../../../fixtures/golden/phase-4/learning-cycle.json" with { type: "json" }
import {
  LearnedCanonicalMap,
  previewLearningCandidates,
  previewLearningCycle,
  type LearnedPair,
  type LearningWindow,
} from "../src/index.ts"
import { f32Hex, readF32 } from "./float-fixture.ts"

function learningSequence(
  namespace: string,
  at: number,
  pairs: readonly LearnedPair[],
): LearningWindow {
  const headers = pairs
    .flatMap(({ token, canonical }) => [canonical, token])
    .map((content, i) => ({
      record: { id: String(i).padStart(4, "0"), namespace, content },
      timestamp: i * 500,
      dna: "layer" + i,
      sdrIndices: [i],
      nextId: i % 2 === 0 ? String(i + 1).padStart(4, "0") : null,
    }))
  return { namespace, at, minCooccurrence: 1, headers }
}

for (const { name, input, expected } of cycleGolden.cases) {
  test("Rust approved learning cycle " + name, () => {
    const namespace = "cycles"
    const { seeds, steps, maxLearnedPairs } = input
    const settings = { namespace, maxLearnedPairs, minConfidence: readF32(input.minConfidence) }
    const policy = {
      ...settings,
      confidenceBoost: readF32(input.confidenceBoost),
      confidenceDecay: readF32(input.confidenceDecay),
    }
    const map = new LearnedCanonicalMap(settings)
    map.seed({ namespace, at: 0, pairs: seeds })
    let previous = map.snapshot(namespace)
    const actual = steps.map((pairs, index) => {
      const at = 1_000_000 + index
      const window = learningSequence(namespace, at, pairs)
      const approved = previewLearningCandidates(window).candidates
      expect(approved).toHaveLength(pairs.length)
      const result = previewLearningCycle(window, previous, {
        ...policy,
        approved,
        at,
        previousCycles: previous.totalCycles,
      })
      const { next, newPairs, confirmedPairs, decayedPairs, totalActive } = result
      expect(result.conflicts).toStrictEqual([])
      expect(result.protectedSeeds).toStrictEqual([])
      expect(next.lastCycle).toBe(at)
      previous = new LearnedCanonicalMap(settings, next).snapshot(namespace)
      expect(previous).toStrictEqual(next)
      return {
        newPairs,
        confirmedPairs,
        decayedPairs,
        totalActive,
        totalCycles: next.totalCycles,
        entries: next.entries.map(({ token, canonical, source, confidence, observations }) => ({
          token,
          canonical,
          source,
          confidence: f32Hex(confidence),
          observations,
        })),
      }
    })
    expect(actual).toStrictEqual(expected)
  })
}
