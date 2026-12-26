import golden from "../../../fixtures/golden/phase-4/concept.json" with { type: "json" }
import { Schema } from "effect"
import { expect, test } from "vite-plus/test"
import { ConceptInput } from "../src/generated/memory.ts"
import { discoverConcepts } from "../src/index.ts"

for (const { name, input, expected } of golden.cases) {
  test("Rust standard concept discovery — " + name, () => {
    const data = Schema.decodeUnknownSync(ConceptInput)(input)
    const found = discoverConcepts(data)
    const unverified = new Set(
      data.beliefs.filter((b) => b.worldVerdict === "EvidenceDebt").map((b) => b.beliefId),
    )
    const candidates = found.candidates.map(({ unverifiedBeliefIds, ...candidate }) => {
      expect(unverifiedBeliefIds).toStrictEqual(
        candidate.beliefIds.filter((id) => unverified.has(id)),
      )
      return candidate
    })
    expect({ ...found, candidates }).toStrictEqual(expected)
    expect(
      discoverConcepts({
        ...data,
        records: data.records.toReversed(),
        beliefs: data.beliefs.toReversed(),
      }),
    ).toStrictEqual(found)
  })
}
