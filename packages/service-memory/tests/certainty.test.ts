// @aura-aligned src/certainty.rs
import golden from "../../../fixtures/golden/phase-3/certainty.json" with { type: "json" }
import { Effect } from "effect"
import { expect, test } from "vite-plus/test"
import { effectiveSourceType } from "../src/guard.ts"
import { classifyClaim, parseClaimCertainty, RuleClaimClassifierLayer } from "../src/index.ts"

for (const { name, input, expected } of golden.cases) {
  test("Rust claim — " + name, () => {
    const { certainty, confidenceFactor, identityPhrase } = Effect.runSync(
      classifyClaim(input.text).pipe(Effect.provide(RuleClaimClassifierLayer)),
    )
    const { sourceType, relayedByModel } = input
    expect({
      certainty,
      confidenceFactor,
      identityFact: identityPhrase,
      effectiveSourceType: effectiveSourceType({
        sourceType,
        relayedByModel,
        claimCertainty: certainty,
      }),
    }).toStrictEqual(expected)
  })
}

for (const { name, input, expected } of golden.parse) {
  test("Rust certainty name — " + name, () => {
    expect(parseClaimCertainty(input)).toBe(expected ?? undefined)
  })
}
