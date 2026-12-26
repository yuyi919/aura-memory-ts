import { expect, test } from "vite-plus/test"
import ids from "../../../fixtures/golden/phase-4/topology-id.json" with { type: "json" }
import { nodeIdFor } from "../src/index.ts"

for (const { name, input, expected } of ids.cases) {
  test("Rust topology node ID — " + name, () => {
    expect("0x" + nodeIdFor(input.text).toString(16).padStart(16, "0")).toBe(expected.nodeId)
  })
}

test("a node key uses the exact Unicode input and rejects malformed UTF-16", () => {
  expect(nodeIdFor("café") === nodeIdFor("cafe\u0301")).toBe(false)
  expect(nodeIdFor("A") === nodeIdFor("a")).toBe(false)
  expect(nodeIdFor("A") === nodeIdFor(" A ")).toBe(false)
  for (const text of ["\ud800", "x\udfff", "x\ud800\ud800"]) expect(() => nodeIdFor(text)).toThrow()
  expect(() => Reflect.apply(nodeIdFor, null, [101])).toThrow()
})
