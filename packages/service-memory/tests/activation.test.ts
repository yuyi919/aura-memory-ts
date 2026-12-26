import { expect, test } from "vite-plus/test"
import golden from "../../../fixtures/golden/phase-2/activation.json" with { type: "json" }
import { activateAndStrengthen, type Activation } from "../src/activation.ts"

test("the Rust cases cover both rankings of the asymmetric pair and repeated activations", () => {
  expect(golden.cases.map(({ name, input }) => [name, input.rounds])).toStrictEqual([
    ["higher-ranked-b", 1],
    ["higher-ranked-a", 1],
    ["feedback-and-saturation", 4],
    ["missing-forward-and-full-edge", 2],
    ["top-ten", 1],
    ["isolated-uncapped", 1],
    ["empty", 1],
    ["release-count-wrap", 3],
    ["release-count-feedback", 2],
  ])
})

function snapshot(records: ReadonlyMap<string, Activation>) {
  return Array.from(records, ([id, record]) => ({
    id,
    ...record,
    connections: Object.fromEntries(record.connections),
  }))
}

test.each(golden.cases)("matches each Rust patch for $name", ({ input, expected }) => {
  const records = new Map<string, Activation>()
  for (const { id, connections, feedbackNegative, feedbackPositive, ...rest } of input.records) {
    const edges = new Map<string, number>()
    for (const [target, weight] of Object.entries(connections)) {
      if (typeof weight !== "number") throw new Error("Invalid fixture weight")
      edges.set(target, weight)
    }
    records.set(id, {
      ...rest,
      connections: edges,
      ...(feedbackNegative === null ? {} : { feedbackNegative }),
      ...(feedbackPositive === null ? {} : { feedbackPositive }),
    })
  }
  const ids = Object.freeze([...input.rankedIds])
  expect(expected).toHaveLength(input.rounds)
  for (const [round, rows] of expected.entries()) {
    const before = snapshot(records)
    const now = 1_700_000_000.125 + round
    const patch = activateAndStrengthen(records, ids, now)
    expect(snapshot(records)).toStrictEqual(before)
    // In higher-ranked-b, both directions must come from b → a even though a was inserted first.
    const actual = Array.from(patch, ([id, record]) => {
      expect(record.connections).not.toBe(records.get(id)?.connections)
      expect(record.lastActivated).toBe(now)
      expect(record.feedbackNegative).toBe(records.get(id)?.feedbackNegative)
      expect(record.feedbackPositive).toBe(records.get(id)?.feedbackPositive)
      const { strength, activationCount, activationVelocity, connections } = record
      return {
        id,
        strength,
        activationCount,
        activationVelocity,
        connections: Object.fromEntries(connections),
      }
    })
    expect(actual).toStrictEqual(rows)
    for (const [id, record] of patch) records.set(id, record)
  }
})

test("the EMA stays fixed when its previous value already equals the two-day rate", () => {
  const lastActivated = 1_700_000_000.625
  const now = lastActivated + 2 * 86400
  const state: Activation = {
    lastActivated,
    activationVelocity: 0.5,
    activationCount: 1,
    strength: 1,
    connections: new Map(),
  }
  const next = activateAndStrengthen(new Map([["one", state]]), ["one"], now).get("one")
  expect(next?.lastActivated).toBe(now)
  expect(next?.activationVelocity).toBe(state.activationVelocity)
})

test("a missing ranked ID leaves even the already paired records untouched", () => {
  const state: Activation = {
    lastActivated: 12.5,
    activationVelocity: 0,
    activationCount: 0,
    strength: 1,
    connections: new Map(),
  }
  const records = new Map([
    ["a", state],
    ["b", state],
  ])
  const before = snapshot(records)
  expect(() => activateAndStrengthen(records, ["a", "b", "missing"], 16)).toThrow(RangeError)
  expect(snapshot(records)).toStrictEqual(before)
})
