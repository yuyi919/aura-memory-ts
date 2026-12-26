// @aura-aligned src/retention.rs
import golden from "../../../fixtures/golden/phase-3/retention.json" with { type: "json" }
import { expect, test } from "vite-plus/test"
import { isRetentionActive, type RetentionPolicy } from "../src/index.ts"

test("an omitted policy uses the Rust defaults", () => {
  expect(golden.defaults).toStrictEqual({
    maxAgeDays: 0,
    autoDeleteBelowStrength: 0,
    maxRecords: "0",
  })
  expect(isRetentionActive()).toBe(false)
  expect(isRetentionActive({ maxRecords: 0n })).toBe(false)
  expect(isRetentionActive({ autoDeleteBelowStrength: 0.001 })).toBe(true)
  expect(isRetentionActive({ maxAgeDays: Number.MIN_VALUE })).toBe(true)
})

for (const { name, input, expected } of golden.cases) {
  test("Rust retention — " + name, () => {
    if (!("maxRecords" in input)) {
      expect(isRetentionActive({})).toBe(expected)
      return
    }
    const count = BigInt(input.maxRecords)
    const settings: RetentionPolicy = {
      maxAgeDays: Number(input.maxAgeDays),
      autoDeleteBelowStrength: Number(input.autoDeleteBelowStrength),
      maxRecords: count,
    }
    expect(isRetentionActive(settings)).toBe(expected)
    if (Number.isSafeInteger(Number(count)))
      expect(isRetentionActive({ ...settings, maxRecords: Number(count) })).toBe(expected)
  })
}

test("only explicit enumerable options may enable a policy", () => {
  expect(isRetentionActive(Object.create({ maxRecords: 1 }))).toBe(false)
  expect(isRetentionActive(Object.create(null))).toBe(false)
  expect(isRetentionActive(Object.defineProperty({}, "maxAgeDays", { value: 2 }))).toBe(false)
  expect(
    isRetentionActive(Object.create(null, { maxAgeDays: { value: 2, enumerable: true } })),
  ).toBe(true)
})

test("invalid policies fail even if a different option would enable them", () => {
  for (const maxRecords of [-1, 0.1, 2 ** 53, NaN, Infinity, -1n, 1n << 64n])
    expect(() => isRetentionActive({ maxAgeDays: 1, maxRecords })).toThrow()
  for (const bad of [
    null,
    new Map([["maxRecords", -1]]),
    [],
    false,
    { maxAgeDays: "1" },
    { maxAgeDays: undefined },
    { autoDeleteBelowStrength: null },
    { maxRecords: "1" },
    { maxRecord: 1 },
    { maxRecords: true },
  ])
    expect(() => Reflect.apply(isRetentionActive, undefined, [bad])).toThrow()
})
