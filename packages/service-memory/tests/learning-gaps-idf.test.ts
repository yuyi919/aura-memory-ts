import { expect, test } from "vite-plus/test"
import gapFrequencies from "../../../fixtures/golden/phase-4/learning-gap-idf.json" with { type: "json" }
import { previewLearningCandidates, type LearningHeader } from "../src/index.ts"
import { f32Hex } from "./float-fixture.ts"

for (const { name, input, expected } of gapFrequencies.cases) {
  test("Rust learning gap numeric projection " + name, () => {
    const { documents, frequency, swap, support } = input
    const namespace = "idf"
    const headers = Array.from({ length: documents }, (_, i): LearningHeader => {
      const pair = swap ? ["south", "north"] : ["north", "south"]
      const content = pair[i] ?? (i <= frequency ? "north" : "filler")
      return {
        record: { namespace, id: String(i).padStart(4, "0"), content },
        dna: i < 2 ? "together" : "separate" + i,
        timestamp: i < 2 ? i : i * 1000,
        sdrIndices: [i],
        nextId: i === 0 && support === 3 ? "0001" : null,
      }
    })
    const report = previewLearningCandidates({ namespace, at: 1_000_000, headers })
    expect(report.cooccurrencePairs).toBe(expected.cooccurrences)
    expect(report.gapsFound).toBe(expected.gaps)
    expect(report.inspected[0]?.support).toBe(support)
    expect(report.ambiguous).toStrictEqual([])
    expect(report.candidates).toHaveLength(expected.candidate ? 1 : 0)
    const candidate = report.candidates[0]
    if (expected.candidate) {
      if (!candidate) throw new Error("Missing learning candidate")
      expect(f32Hex(candidate.confidence)).toBe(expected.candidate.confidence)
      expect(candidate.token).toBe(expected.candidate.token)
      expect(candidate.canonical).toBe(expected.candidate.canonical)
      expect(expected.candidate.source).toBe("Temporal")
      expect(candidate.source).toBe("multi_source")
    }
    expect(Number(Boolean(candidate && candidate.confidence >= Math.fround(0.3)))).toBe(
      expected.active,
    )
  })
}
