import { Clock, Effect } from "effect"
import { expect, test } from "vite-plus/test"
import fixture from "../../../fixtures/golden/phase-4/semantic-query.json" with { type: "json" }
import { SemanticEnhancer } from "../src/index.ts"
import { SdrEncoder, tanimoto } from "../src/sdr.ts"
import { clockAt } from "./clock.ts"

const day = clockAt(Date.parse(fixture.today + "T12:00:00Z"))
const encoder = new SdrEncoder()

function checkOriginal(expected: (typeof fixture.cases)[number]["expected"]) {
  const base = encoder.encode(expected.resolved)
  const expanded = encoder.encode(expected.expanded)
  expect(base.length).toBe(expected.baseBits)
  expect(expanded.length).toBe(expected.expandedBits)
  const view = new DataView(new ArrayBuffer(4))
  view.setFloat32(0, tanimoto(base, expanded))
  expect(view.getUint32(0).toString(16).padStart(8, "0")).toBe(expected.similarityHex)
}

for (const { name, input, expected } of fixture.cases) {
  test("Rust semantic query — " + name, () => {
    const engine = new SemanticEnhancer(input.config)
    const actual = Effect.runSync(
      engine.expandQuery(input.text).pipe(Effect.provideService(Clock.Clock, day)),
    )
    expect(actual).toStrictEqual({
      resolved: expected.resolved,
      additions: [],
      text: expected.expanded,
    })
    checkOriginal(expected)
  })
}

const carAliases = ["auto", "automobile", "vehicle"]
const carAncestors = ["automobile", "vehicle", "machine", "object"]
const both = ["auto", ...carAncestors]
const additions = new Map<string, readonly string[]>([
  ["one-scalar", []],
  ["two-scalars", []],
  ["unmatched", []],
  ["shared-neighbors", both],
  ["phrase-neighbor", ["not ever"]],
  ["resolved-first", both],
  ["ancestor-chain", ["mammal", "animal", "living_thing"]],
  ["zero-quotas", []],
  ["bounded-per-word", ["auto", "quick", "automobile", "vehicle", "mammal", "animal"]],
  ["synonyms-and-concepts", both],
  ["synonyms-only", carAliases],
  ["concepts-only", carAncestors],
  ["dates-and-synonyms", carAliases],
  ["dates-and-concepts", carAncestors],
])

for (const { issue, name, input, expected } of fixture.observations) {
  test(issue + " never append a second copy of the query — " + name, () => {
    const extra = additions.get(name)
    if (!extra) throw new Error("Missing product expectation")
    const engine = new SemanticEnhancer(input.config)
    const { resolved } = expected
    const result = Effect.runSync(
      engine.expandQuery(input.text).pipe(Effect.provideService(Clock.Clock, day)),
    )
    checkOriginal(expected)
    expect(expected.expanded.startsWith(resolved + " " + resolved.split(" ")[0])).toBe(true)
    expect(result.text === expected.expanded).toBe(false)
    expect(result).toStrictEqual({
      resolved,
      additions: extra,
      text: [resolved, ...extra].join(" "),
    })
    if (!extra.length) {
      expect(expected.baseBits < expected.expandedBits).toBe(true)
      expect([...encoder.encode(result.text)]).toStrictEqual([...encoder.encode(resolved)])
    }
  })
}

test("the same temporal query exercises all eight switch settings", () => {
  const rows = [...fixture.cases, ...fixture.observations].filter(
    (row) => row.input.text === "today car",
  )
  const modes = rows.map(({ input: { config } }) =>
    [config.expandSynonyms, config.useConcepts, config.resolveTemporal].join("/"),
  )
  expect(new Set(modes).size).toBe(8)
  expect(fixture.observations.map((row) => row.name)).toStrictEqual([...additions.keys()])
})
