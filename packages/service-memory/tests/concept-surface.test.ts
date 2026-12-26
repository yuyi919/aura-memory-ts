import truth from "../../../fixtures/golden/phase-4/concept-surface.json" with { type: "json" }
import { Schema } from "effect"
import { expect, test } from "vite-plus/test"
import { ConceptCandidate, ConceptSurfaceOptions } from "../src/generated/memory.ts"
import { surfaceConcepts } from "../src/index.ts"

const decodeCandidates = Schema.decodeUnknownSync(Schema.Array(ConceptCandidate))

for (const { name, input, expected } of truth.cases) {
  test("Rust concept inspection — " + name, () => {
    const candidates = decodeCandidates(input.candidates)
    const options = Schema.decodeUnknownSync(ConceptSurfaceOptions)(input.options)
    for (const rows of [candidates, candidates.toReversed()]) {
      const actual = surfaceConcepts(rows, options).map(({ unverifiedBeliefIds, ...rest }) => {
        expect(unverifiedBeliefIds).toStrictEqual([])
        return rest
      })
      expect(actual).toStrictEqual(expected)
    }
  })
}
