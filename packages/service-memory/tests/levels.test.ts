// @aura-aligned src/levels.rs
import golden from "../../../fixtures/golden/phase-3/levels.json" with { type: "json" }
import { expect, test } from "vite-plus/test"
import { describeMemoryLevel } from "../src/index.ts"

test("all Rust levels and the invalid boundaries are represented", () => {
  expect(golden.cases.map(({ input }) => input.value)).toStrictEqual([0, 1, 2, 3, 4, 5, 255])
  expect(describeMemoryLevel()).toStrictEqual(
    golden.cases.find((row) => row.name === "default-working")?.expected,
  )
})

test.each(golden.cases)("matches Rust Level for $name", ({ input, expected }) => {
  expect(describeMemoryLevel(input.value)).toStrictEqual(expected)
})
