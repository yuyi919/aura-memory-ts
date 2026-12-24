import { expect, test } from "vite-plus/test"
import fixture from "../../../fixtures/golden/phase-2/canonical.json" with { type: "json" }
import { CanonicalProjector, incrementCount, stripDiacritics } from "../src/canonical.ts"

function pair([from, to]: string[]): [string, string] {
  if (from === undefined || to === undefined) throw new Error("missing canonical pair")
  return [from, to]
}

test("Rust folds a limited alphabet, including Æ and Þ but excluding Ÿ", () => {
  expect(fixture.cases).toHaveLength(7)
  expect(stripDiacritics(fixture.stripDiacritics.input)).toBe(fixture.stripDiacritics.expected)
})

test("the counter increment matches AtomicU64 beyond JS safe integers and at wraparound", () => {
  expect(fixture.counters).toHaveLength(4)
  for (const { input, expected } of fixture.counters) {
    expect(incrementCount(BigInt(input))).toBe(BigInt(expected))
  }
})

for (const { name, input, expected } of fixture.cases) {
  test(name, () => {
    const projector = input.groups.length
      ? CanonicalProjector.fromGroups(input.groups)
      : input.pairs.length
        ? CanonicalProjector.fromPairs(input.pairs.map(pair))
        : CanonicalProjector.empty()
    projector.merge(CanonicalProjector.fromPairs(input.merge.map(pair)))
    for (const entry of input.insert) projector.insert(...pair(entry))

    expect(projector.size).toBe(expected.size)
    expect(projector.isEmpty()).toBe(expected.empty)
    expect(input.tokens.map((token) => projector.projectToken(token))).toStrictEqual(
      expected.lookups.map((value) => value ?? undefined),
    )
    expect(projector.stats()).toStrictEqual(expected.afterTokens.map(BigInt))
    const results = input.texts.map((text) => ({
      text: projector.project(text),
      stats: projector.stats(),
    }))
    expect(results).toStrictEqual(
      expected.projections.map(({ text, stats }) => ({ text, stats: stats.map(BigInt) })),
    )
  })
}

test("merging copies missing mappings without resetting or importing counts", () => {
  const target = CanonicalProjector.fromPairs([["A", ""]])
  const donor = CanonicalProjector.fromPairs([
    ["A", "override"],
    ["B", "value"],
  ])
  expect(target.project("A unknown")).toBe(" unknown")
  expect(donor.project("B")).toBe("value")
  target.merge(donor)
  donor.insert("B", "changed")
  expect(target.projectToken("A")).toBe("")
  expect(target.project("A B")).toBe(" value")
  expect(target.stats()).toStrictEqual([3n, 1n])
  expect(donor.stats()).toStrictEqual([1n, 0n])
})
