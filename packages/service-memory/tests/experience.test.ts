import golden from "../../../fixtures/golden/phase-3/experience.json" with { type: "json" }
import { Schema } from "effect"
import { expect, test } from "vite-plus/test"
import { experienceBand } from "../src/experience.ts"
import { ExperienceSource, GeneratedClaimInput } from "../src/generated/memory.ts"
import {
  compareExperienceClaim,
  describeExperienceSource,
  ExperienceThresholds,
  inspectGeneratedClaim,
} from "../src/index.ts"

test("all ten experience constants match Rust exactly", () => {
  expect(ExperienceThresholds).toStrictEqual(golden.thresholds)
})
for (const { name, input, expected } of golden.sources) {
  test("Rust experience source — " + name, () => {
    expect(
      describeExperienceSource(Schema.decodeUnknownSync(ExperienceSource)(input)),
    ).toStrictEqual(expected)
  })
}
for (const { name, input, expected } of golden.cases) {
  test("Rust generated claim guards — " + name, () => {
    const { passesContradictionGuard, ...result } = inspectGeneratedClaim(
      Schema.decodeUnknownSync(GeneratedClaimInput)(input),
    )
    expect({ ...result, allowStore: passesContradictionGuard }).toStrictEqual(expected)
    if (name === "negative-zero") expect(result.confidence).toBe(-0)
  })
}
for (const { name, input, expected } of golden.bands) {
  test("threshold comparisons — " + name, () => {
    expect(experienceBand(input)).toBe(expected)
  })
}
for (const { name, input, expected } of golden.pairs) {
  test("Rust general SDR Tanimoto — " + name, () => {
    const [text, content] = input
    if (text === undefined || content === undefined) throw new Error("Expected a text pair")
    const reference = { namespace: "lab", content }
    expect(compareExperienceClaim("lab", text, reference).similarity).toBe(expected)
  })
}
