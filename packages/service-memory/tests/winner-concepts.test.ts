import { expect, test } from "vite-plus/test"
import winnerCases from "../../../fixtures/golden/phase-4/winner-concepts.json" with { type: "json" }
import { compareUtf8 } from "../src/lexical.ts"
import { f32Hex } from "./float-fixture.ts"
import { decide, repeatRound, winnerInput } from "./winner-input.ts"

for (const { name, input, expected } of winnerCases.cases) {
  test("Rust belief and concept engines " + name, () => {
    const round = repeatRound(winnerInput({ records: input.records.toReversed() }), input.cycles)
    const { discovery, excluded } = round.discoverConcepts(decide(round, "EvidenceDebt").reverse())
    expect(excluded).toStrictEqual([])
    const members = new Map(
      round.beliefs.map((b) => [
        b.beliefId,
        b.hypotheses.find((h) => h.id === b.winnerId)?.prototypeRecordIds,
      ]),
    )
    const candidates = discovery.candidates.map(
      ({
        beliefIds,
        unverifiedBeliefIds,
        supportMass,
        confidence,
        stability,
        cohesion,
        abstractionScore,
        ...rest
      }) => {
        expect(unverifiedBeliefIds).toStrictEqual(beliefIds)
        const groups = beliefIds
          .map((id) => members.get(id))
          .sort((a, b) => compareUtf8(a?.[0] ?? "", b?.[0] ?? ""))
        return {
          ...rest,
          groups,
          supportMass: f32Hex(supportMass),
          confidence: f32Hex(confidence),
          stability: f32Hex(stability),
          cohesion: f32Hex(cohesion),
          abstractionScore: f32Hex(abstractionScore),
        }
      },
    )
    expect({ ...discovery, candidates }).toStrictEqual(expected)
  })
}
