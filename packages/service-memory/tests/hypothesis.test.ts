import golden from "../../../fixtures/golden/phase-3/hypothesis.json" with { type: "json" }
import { expect, test } from "vite-plus/test"
import { scoreHypothesis } from "../src/index.ts"

for (const { name, input, expected } of golden.cases) {
  test("Rust hypothesis — " + name, () => {
    expect(scoreHypothesis(input)).toStrictEqual(expected)
    expect(scoreHypothesis({ ...input, evidence: input.evidence.toReversed() })).toStrictEqual(
      expected,
    )
  })
}
