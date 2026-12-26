import { expect, test } from "vite-plus/test"
import mapSamples from "../../../fixtures/golden/phase-4/learned-map.json" with { type: "json" }
import { LearnedCanonicalMap } from "../src/index.ts"
import { f32Hex, readF32 } from "./float-fixture.ts"

for (const { name, input, expected } of mapSamples.cases) {
  test("Rust learned map " + name, () => {
    const namespace = "samples"
    const settings = { namespace, minConfidence: readF32(input.minConfidence) }
    const map = new LearnedCanonicalMap(settings)
    const added = input.batches.map((pairs, i) => map.seed({ namespace, at: 100 + i, pairs }))
    const state = map.snapshot(namespace)
    for (const current of [map, new LearnedCanonicalMap(settings, state)]) {
      const { version, totalCycles, entries } = current.snapshot(namespace)
      const projection = current.projection(namespace)
      expect({
        added,
        active: projection.length,
        total: entries.length,
        cycles: totalCycles,
        version,
        entries: entries.map(({ token, canonical, confidence, source, observations }) => ({
          token,
          canonical,
          confidence: f32Hex(confidence),
          source,
          observations,
        })),
        projection,
        lookups: input.queries.map((word) => current.lookup(namespace, word)),
        texts: input.texts.map((text) => current.project(namespace, text)),
      }).toStrictEqual(expected)
    }
  })
}
