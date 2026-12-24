// @aura-aligned src/credibility.rs
import golden from "../../../fixtures/golden/phase-2/credibility.json" with { type: "json" }
import { expect, test } from "vite-plus/test"
import {
  effectiveCredibility,
  kindFromEntries,
  kindFromRecord,
  multiplier,
} from "../src/credibility.ts"
import { SourceCredibility } from "../src/index.ts"

test("the Rust corpus covers the built-in table, overrides, tokens and records", () => {
  expect(golden.cases.map((row) => row.input.urls.length)).toStrictEqual([43, 22, 12, 12])
  expect(golden.entries).toHaveLength(36)
  expect(golden.records).toHaveLength(23)
})

test.each(golden.cases)(
  "matches scores and the final override snapshot for $name",
  ({ input, expected }) => {
    const source = new SourceCredibility()
    for (const { domain, score } of input.overrides) {
      if (score === null) source.removeOverride(domain)
      else source.setOverride(domain, score)
    }
    expect(input.urls.map((url) => source.getScore(url))).toStrictEqual(expected.scores)
    expect(Object.fromEntries(source.getOverrides())).toStrictEqual(expected.overrides)
  },
)

test("the table is local, reads are snapshots and an override never applies to a parent fallback", () => {
  const source = new SourceCredibility()
  const other = new SourceCredibility()
  source.setOverride("BBC.COM", 0)
  const before = source.getOverrides()
  expect(source.getScore("www.bbc.com")).toBe(0)
  expect(source.getScore("video.bbc.com")).toBe(Math.fround(0.8))
  expect(other.getScore("bbc.com")).toBe(Math.fround(0.8))
  source.removeOverride("BbC.com")
  expect(source.getScore("bbc.com")).toBe(Math.fround(0.8))
  expect(before.get("bbc.com")).toBe(0)
  for (const score of [Infinity, -Infinity, Number.NaN]) {
    expect(() => source.setOverride("bbc.com", score)).toThrow(RangeError)
  }
  expect(source.getOverrides().size).toBe(0)
})

test.each(golden.entries)(
  "classifies structured Rust tokens and multiplies f32 scores, case %#",
  ({ input, expected }) => {
    const kind = kindFromEntries(input.entries)
    expect(kind).toBe(expected.kind)
    expect(multiplier(kind)).toBe(expected.multiplier)
    expect(input.scores.map((score) => effectiveCredibility(score, kind))).toStrictEqual(
      expected.scores,
    )
  },
)

test.each(golden.records)(
  "matches tag, line and source-type precedence for Rust record %#",
  ({ input, expected }) => {
    expect(kindFromRecord(input.tags, input.sourceType, input.cuProvenance ?? undefined)).toBe(
      expected,
    )
  },
)

test("ASCII markers, Rust whitespace and mixed evidence respect entry boundaries", () => {
  expect(kindFromEntries(["tool"])).toBe("lived_consequence")
  expect(kindFromEntries(["tool/check"])).toBe("external_source")
  expect(kindFromEntries(["latest world news"])).toBe("external_source")
  expect(kindFromEntries(["model:source"])).toBe("model_generated")
  expect(kindFromEntries(["model", "source"])).toBe("external_source")
  expect(kindFromRecord([], "generated", "model\rsource")).toBe("model_generated")
  expect(kindFromRecord([], "generated", "model\r\nsource")).toBe("external_source")
  expect(kindFromRecord([], "generated", "model\u{2028}source")).toBe("model_generated")
  expect(kindFromRecord([], "generated", "model\nsdk:log")).toBe("lived_consequence")
})

test("a malformed Unicode input never enters the reputation table", () => {
  const source = new SourceCredibility()
  expect(() => source.getScore("https://\udc00")).toThrow(RangeError)
  expect(() => source.setOverride("\ud800", 1)).toThrow(RangeError)
  expect(() => source.removeOverride("\ud800")).toThrow(RangeError)
  expect(source.getOverrides().size).toBe(0)
})
