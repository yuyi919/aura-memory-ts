import { expect, test } from "vite-plus/test"
import orderOracle from "../../../fixtures/golden/phase-4/causal-order.json" with { type: "json" }
import { scoreCausalPattern, type CausalRecord } from "../src/index.ts"
import { f32Hex, readF32 } from "./float-fixture.ts"

for (const { input, expected } of orderOracle.cases) {
  test("UP-044 all six observed discovery orders converge to the UTF-8 ascending promotion", () => {
    const strengths = input.strengthsHex.map(readF32)
    const records: CausalRecord[] = [input.cause, ...input.effectIds].map((id, i) => {
      const strength = strengths[i]
      if (strength === undefined) throw new Error("Missing strength")
      return {
        id,
        namespace: input.namespace,
        createdAt: i === 0 ? input.causeTime : input.effectTime,
        strength,
        semanticType: "fact",
        content: "event " + i,
        tags: i === 0 ? [] : [input.tag],
      }
    })
    const first = expected.find((row) => row.effectIds.join() === input.effectIds.join())
    expect(first?.state).toBe("Stable")
    expect(first?.strengthHex).toBe("3f400000")
    expect(expected).toHaveLength(6)
    expect(new Set(expected.map((row) => row.effectIds.join())).size).toBe(6)
    expect(
      expected.filter((row) => row.state === "Candidate" && row.strengthHex === "3f3fffff"),
    ).toHaveLength(2)
    for (const row of expected) {
      const edges = row.effectIds.map((effectId) => ({
        causeId: input.cause,
        effectId,
        explicit: true,
      }))
      for (const rows of [records, records.toReversed()]) {
        const result = scoreCausalPattern({
          namespace: input.namespace,
          records: rows,
          edges,
          competingSupport: 0,
          competingOutcomes: 0,
        })
        expect(f32Hex(result.outcomeStability)).toBe(first?.stabilityHex)
        expect(f32Hex(result.evidence.strength)).toBe(first?.strengthHex)
        expect(result.assessment.state).toBe(first?.state)
        expect(result.assessment.kind).toBe(null)
      }
    }
  })
}
