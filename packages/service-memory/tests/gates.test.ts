// @aura-aligned src/gates.rs
import golden from "../../../fixtures/golden/phase-3/gates.json" with { type: "json" }
import { expect, test } from "vite-plus/test"
import { GateRegistry } from "../src/index.ts"

test("all Rust gate names, precision and values are preserved", () => {
  expect(golden.cases).toHaveLength(22)
  const entries = golden.cases.map(({ input, expected }) => [input.name, expected])
  expect(Object.keys(GateRegistry)).toHaveLength(entries.length)
  expect(GateRegistry).toStrictEqual(Object.fromEntries(entries))
})

test("a consumer cannot edit the shared thresholds", () => {
  expect(Object.isFrozen(GateRegistry)).toBe(true)
  expect(Reflect.set(GateRegistry, "BELIEF_CHURN_STABLE_MAX", 1)).toBe(false)
  expect(Reflect.deleteProperty(GateRegistry, "RECALL_LATENCY_MAX_MS")).toBe(false)
  expect(GateRegistry.BELIEF_CHURN_STABLE_MAX).toBe(Math.fround(0.1))
  expect(GateRegistry.RECALL_LATENCY_MAX_MS).toBe(2)
})
