import golden from "../../../fixtures/golden/phase-3/salience.json" with { type: "json" }
import { expect, test } from "vite-plus/test"
import { SalienceScorer } from "../src/index.ts"

for (const { name, input, expected } of golden.cases) {
  test("Rust salience — " + name, () => {
    const scorer = new SalienceScorer(input.weights ?? undefined)
    const result = {
      ...scorer.computeSalience(input.text),
      scoreText: scorer.scoreText(input.text),
      safetyCritical: scorer.isSafetyCritical(input.text),
      standaloneResonance: scorer.computeSalience(input.text, input.similarities).resonance,
    }
    expect(result).toStrictEqual(expected)
    if (name === "negative-zero") expect(result.total).toBe(-0)
  })
}
