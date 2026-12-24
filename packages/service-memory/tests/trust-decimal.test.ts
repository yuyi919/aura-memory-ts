import { expect, test } from "vite-plus/test"
import golden from "../../../fixtures/golden/phase-2/trust-decimal.json" with { type: "json" }
import { formatTrustScore, parseTrustScore } from "../src/trust-decimal.ts"
import { makeTrustScorer } from "../src/trust.ts"

const score = makeTrustScorer({ recencyBoostMax: 0 })

test("the Rust fixture covers both parsing and stamping", () => {
  expect(golden.cases).toHaveLength(42)
  expect(golden.stamps).toHaveLength(9)
})

test.each(golden.cases)(
  "matches Rust f32 and effective trust for $input",
  ({ input, expected }) => {
    const trustScore = parseTrustScore(input ?? undefined)
    expect(trustScore).toBe(Number(expected.parsed))
    expect(score({ source: "agent-interactive", sourceType: "recorded", trustScore }, 0)).toBe(
      Number(expected.effective),
    )
  },
)

test.each(golden.stamps)("matches stamp_provenance for $input", ({ input, expected }) => {
  expect(formatTrustScore(Number(input))).toBe(expected)
})

test("a nonzero digit far beyond a midpoint still breaks the tie", () => {
  const midpoint = "0.5000000298023223876953125" + "0".repeat(100_000)
  expect(parseTrustScore(midpoint)).toBe(0.5)
  expect(parseTrustScore(midpoint + "1")).toBe(0.5 + 2 ** -24)
})
