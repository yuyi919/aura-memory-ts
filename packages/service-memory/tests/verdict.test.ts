import golden from "../../../fixtures/golden/phase-3/verdict.json" with { type: "json" }
import { Schema } from "effect"
import { expect, test } from "vite-plus/test"
import { ScopedVerdict } from "../src/generated/memory.ts"
import { previewConsequence, previewRefutationClear } from "../src/index.ts"

for (const { name, input, expected } of golden.cases) {
  test("Rust external verdict — " + name, () => {
    const state = Schema.decodeUnknownSync(ScopedVerdict)(input.current)
    const event = input.event
    const result =
      event.reason !== undefined
        ? previewRefutationClear(state, event)
        : previewConsequence(state, event)
    expect(result).toStrictEqual(expected)
  })
}
