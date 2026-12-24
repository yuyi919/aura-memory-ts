import { expect, test } from "vite-plus/test"
import fixture from "../../../fixtures/golden/phase-2/synonym.json" with { type: "json" }
import { SynonymRing } from "../src/synonym.ts"

test("the Rust corpus includes both observed neighbor orders", () => {
  expect(fixture.cases).toHaveLength(7)
  const orders = fixture.cases
    .map(({ input }) => input.iterationOrder)
    .filter((order) => order.length)
  expect(orders).toStrictEqual([
    ["large", "huge"],
    ["huge", "large"],
  ])
})

for (const { name, input, expected } of fixture.cases) {
  test(name, () => {
    const ring = new SynonymRing()
    for (const group of input.groups) ring.addGroup(group)
    for (const [a, b] of input.pairs) {
      if (a === undefined || b === undefined) throw new Error("missing synonym pair")
      ring.addPair(a, b)
    }
    expect(ring.size).toBe(expected.size)
    expect(ring.isEmpty()).toBe(expected.empty)
    const lookups = input.tokens.map((token) => ({
      contains: ring.contains(token),
      members: ring.get(token),
    }))
    expect(lookups).toStrictEqual(
      expected.lookups.map(({ contains, members }) => ({
        contains,
        members: members === null ? undefined : new Set(members),
      })),
    )
    // Both Rust samples build the same group. Reproduce only BIG's observed order
    // on a second ring after checking the original group's complete membership.
    let replay = ring
    if (input.iterationOrder.length) {
      expect(input.groups).toStrictEqual([["BIG", "large", "huge"]])
      expect(input.pairs).toStrictEqual([])
      expect(new Set(input.iterationOrder)).toStrictEqual(ring.get("BIG"))
      replay = new SynonymRing()
      replay.addGroup(["BIG", ...input.iterationOrder])
      expect(Array.from(replay.get("BIG") ?? [])).toStrictEqual(input.iterationOrder)
    }
    expect(input.texts.map((text) => replay.expand(text))).toStrictEqual(expected.expanded)
  })
}

test("new links affect subsequent expansions without adding transitive synonyms", () => {
  const ring = new SynonymRing()
  ring.addPair("red", "rose")
  expect(ring.expand("Red RED")).toBe("Red RED rose")
  ring.addPair("rose", "pink")
  expect(ring.expand("Red RED")).toBe("Red RED rose")
  expect(ring.expand("Pink Red")).toBe("Pink Red rose")
})
