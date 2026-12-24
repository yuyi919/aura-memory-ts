import { expect, test } from "vite-plus/test"
import golden from "../../../fixtures/golden/phase-2/trust.json" with { type: "json" }
import { makeTrustScorer, parseTimestamp } from "../src/trust.ts"

test("the trust fixture covers chrono and recall scoring", () => {
  expect(golden.timestamps).toHaveLength(36)
  expect(golden.cases).toHaveLength(42)
})

test.each(golden.timestamps)("matches chrono timestamp() for $input", ({ input, expected }) => {
  expect(parseTimestamp(input)).toBe(expected === null ? undefined : Number(expected))
})

test.each(golden.cases)("matches Rust effective trust for $name", ({ input, expected }) => {
  const { evidence, nowUnix, settings } = input
  const { sourceAuthority, ...decay } = settings
  const score = makeTrustScorer({
    ...decay,
    ...(sourceAuthority && { sourceAuthority: new Map(Object.entries(sourceAuthority)) }),
  })
  expect(score(evidence, nowUnix)).toBe(expected)
})

test("the scoring snapshot is isolated from subsequent changes to weights and decay", () => {
  const sourceAuthority = new Map([["lab", 0.5]])
  const settings = { sourceAuthority, recencyBoostMax: 0.25, recencyHalfLifeDays: 2 }
  const score = makeTrustScorer(settings)
  sourceAuthority.set("lab", 0)
  settings.recencyBoostMax = 0
  settings.recencyHalfLifeDays = 1
  const evidence = { source: "lab", timestamp: "1970-01-01T00:00:00Z" }
  expect(score(evidence, 86400)).toBe(0.3125)
  expect(score(evidence, 0)).toBe(0.375)
})

test.each([-1, -Number.MIN_VALUE, NaN, Infinity, -Infinity, Number.MAX_VALUE])(
  "rejects invalid f32 settings %s during construction",
  (value) => {
    expect(() => makeTrustScorer({ sourceAuthority: new Map([["lab", value]]) })).toThrow(
      RangeError,
    )
    expect(() => makeTrustScorer({ recencyBoostMax: value })).toThrow(RangeError)
    expect(() => makeTrustScorer({ recencyHalfLifeDays: value })).toThrow(RangeError)
  },
)

test("a half-life must still be positive after rounding to f32", () => {
  for (const recencyHalfLifeDays of [0, Number.MIN_VALUE]) {
    expect(() => makeTrustScorer({ recencyHalfLifeDays })).toThrow(RangeError)
  }
})

test("a disabled boost stays zero when the f32 age ratio overflows", () => {
  const score = makeTrustScorer({ recencyBoostMax: 0, recencyHalfLifeDays: 2 ** -149 })
  expect(score({}, 0)).toBe(makeTrustScorer()({}, 0))
})

test("authority keys must contain only Unicode scalars", () => {
  const sourceAuthority = new Map([["lab\udfff", 0.5]])
  expect(() => makeTrustScorer({ sourceAuthority })).toThrow(RangeError)
})
