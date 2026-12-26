import { expect, test } from "vite-plus/test"
import { boundedOrder } from "../src/bounded-order.ts"
import oracle from "../../../fixtures/golden/phase-4/bounded-order.json" with { type: "json" }

function assertBounded(requested: readonly number[]) {
  const result = boundedOrder(requested)
  if (
    result.length !== requested.length ||
    new Set(result).size !== requested.length ||
    result.some((id, i) => Math.abs(i - id) > 2 || id < 0 || id >= result.length)
  )
    throw new Error("Lost or over-shifted item in " + requested.join(","))
  return result
}
test("All permutations of pages of size 4..8 respect ±2, preserving every feasible upstream order", () => {
  let valid = 0,
    corrected = 0
  expect(oracle.cases.map((row) => row.input.size)).toStrictEqual([4, 5, 6, 7, 8])
  for (const {
    input: { size: n },
    expected: { orders },
  } of oracle.cases) {
    const raw = orders.flatMap((block) => block.split(" "))
    let cursor = 0
    const permutation = Array.from({ length: n }, (_, i) => i)
    function visit(prefix: number[]) {
      if (prefix.length === n) {
        const encoded = raw[cursor++]
        if (!encoded || encoded.split("").sort().join("") !== permutation.join(""))
          throw new Error("Invalid Rust order at " + cursor)
        const expected = Array.from(encoded, Number)
        const result = assertBounded(Object.freeze(prefix))
        if (expected.some((v, i) => Math.abs(v - i) > 2)) corrected++
        else {
          if (expected.some((v, i) => v !== result[i]))
            throw new Error("Changed feasible order " + prefix.join(","))
          valid++
        }
        return
      }
      for (const i of permutation) if (!prefix.includes(i)) visit([...prefix, i])
    }
    visit([])
    expect(cursor).toBe(raw.length)
  }
  expect([valid, corrected]).toStrictEqual([13_460, 32_764])
})

test("Guard conserves every result when far-apart blocks alternate or reverse", () => {
  for (const n of [9, 10, 11, 20, 21, 40, 50, 100, 1000, 50000]) {
    const page = Array.from({ length: n }, (_, i) => i)
    assertBounded(page.toReversed())
    assertBounded([...page.slice(Math.floor(n / 2)), ...page.slice(0, Math.floor(n / 2))])
    assertBounded(page.toSorted((a, b) => (a % 2) - (b % 2) || b - a))
  }
})
