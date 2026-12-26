import golden from "../../../fixtures/golden/phase-3/dynamics.json" with { type: "json" }
import { expect, test } from "vite-plus/test"
import {
  describeMemoryLevel,
  inspectMemoryDynamics,
  type MemoryDynamicsInput,
} from "../src/index.ts"

function trace(
  input: MemoryDynamicsInput,
  field: "legacyStrength" | "routeStrength",
  rounds: number,
) {
  let strength = input.strength
  return Array.from({ length: rounds }, () => {
    strength = inspectMemoryDynamics({ ...input, strength })[field]
    return strength
  })
}

test("the two decay traces cover the same steps with an extended twenty-tick example", () => {
  expect(golden.cases).toHaveLength(49)
  const lengths = golden.cases.map(({ expected }) => expected.legacy.length)
  expect(Math.max(...lengths)).toBe(20)
  expect(lengths.reduce((sum, count) => sum + count, 0)).toBe(146)
})

test.each(golden.cases)(
  "matches Record gates, importance and both Rust decay traces for $name",
  ({ input, expected }) => {
    const { legacy, route, ...facts } = expected
    expect(legacy.length).toBeGreaterThan(0)
    expect(route).toHaveLength(legacy.length)
    const info = inspectMemoryDynamics(input)
    expect(info).toStrictEqual({
      ...facts,
      level: describeMemoryLevel(input.level),
      legacyStrength: legacy[0],
      routeStrength: route[0],
    })
    expect(trace(input, "legacyStrength", legacy.length)).toStrictEqual(legacy)
    expect(trace(input, "routeStrength", route.length)).toStrictEqual(route)
  },
)
