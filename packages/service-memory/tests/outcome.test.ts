// @aura-aligned src/outcome.rs
import oracle from "../../../fixtures/golden/phase-1/outcome.json" with { type: "json" }
import { expect, test } from "vite-plus/test"
import {
  countOutcomeSignals,
  outcomeMetadataKey,
  parseOutcome,
  recordOutcomeSignals,
  type OutcomeClassifier,
} from "../src/index.ts"

test("outcome metadata is read via the exact upstream key", () => {
  expect(outcomeMetadataKey).toBe(oracle.metadataKey)
})

const classifier: OutcomeClassifier = parseOutcome
for (const { input, expected } of oracle.parse) {
  test("Rust outcome classifier " + JSON.stringify(input), () => {
    expect(classifier(input)).toBe(expected ?? undefined)
  })
}

for (const { name, input, expected } of oracle.cases) {
  test("Rust outcome record " + name, () => {
    expect(recordOutcomeSignals(input)).toStrictEqual(expected)
    expect(countOutcomeSignals([input])).toStrictEqual(expected)
  })
}

for (const { input, expected } of oracle.batches) {
  test("Rust outcome batch " + JSON.stringify(input), () => {
    const rows = input.map((index) => {
      const record = oracle.cases[index]
      if (!record) throw new Error("Unknown record")
      return record.input
    })
    expect(countOutcomeSignals(rows)).toStrictEqual(expected)
    expect(countOutcomeSignals(rows.toReversed())).toStrictEqual(expected)
  })
}
