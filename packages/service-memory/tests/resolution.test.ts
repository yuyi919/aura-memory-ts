import golden from "../../../fixtures/golden/phase-3/resolution.json" with { type: "json" }
import { expect, test } from "vite-plus/test"
import { resolveBelief } from "../src/index.ts"

for (const { name, input, expected } of golden.cases) {
  test("Rust belief resolution — " + name, () => {
    expect(resolveBelief(input)).toStrictEqual(expected)
    const group = { ...input.group, evidence: input.group.evidence.toReversed() }
    expect(
      resolveBelief({
        ...input,
        group,
        contradictions: input.contradictions.toReversed(),
        opposingIds: input.opposingIds.toReversed(),
      }),
    ).toStrictEqual(expected)
  })
}
