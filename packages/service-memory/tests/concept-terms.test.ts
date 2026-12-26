import { expect, test } from "vite-plus/test"
import fixture from "../../../fixtures/golden/phase-4/concept-terms.json" with { type: "json" }
import { canonicalTokens, extractTerms, jaccard } from "../src/concept-terms.ts"
import { compareUtf8 } from "../src/lexical.ts"

test("concept tokens, adjacent similarities and ordered terms match pinned Rust", () => {
  expect(fixture.cases).toHaveLength(12)
  for (const { name, input, expected } of fixture.cases) {
    const sets = input.contents.map(canonicalTokens)
    const adjacentJaccard: number[] = []
    let previous: ReadonlySet<string> | undefined
    for (const current of sets) {
      if (previous) adjacentJaccard.push(jaccard(previous, current))
      previous = current
    }
    expect(
      {
        tokens: sets.map((set) => [...set].sort(compareUtf8)),
        adjacentJaccard,
        ...extractTerms(input.contents),
      },
      name,
    ).toEqual(expected)
  }
})

test("canonical aliases and suffixes affect similarity without rewriting the displayed terms", () => {
  const texts = ["DEPLOY deployments (db) _vi_ post-deploys", "deployed USING deploy"]
  expect(texts.map(canonicalTokens)).toEqual([new Set(["deploy"]), new Set(["deploy"])])
  expect(extractTerms(texts)).toEqual({
    coreTerms: ["deploy"],
    shellTerms: ["db", "deployed", "deployments", "post-deploys", "using", "vi"],
  })
})

test("document counts include empty documents and ignore repeated words within a document", () => {
  const contents = [
    "alpha beta rare rare rare",
    "alpha beta",
    ...Array<string>(5).fill("alpha"),
    "",
    "",
    "",
  ]
  const expected = { coreTerms: ["alpha"], shellTerms: ["beta"] }
  expect(extractTerms(contents)).toEqual(expected)
  expect(extractTerms(contents.toReversed())).toEqual(expected)
})

test("Jaccard uses f32 for non-empty unions and zero for two empty sets", () => {
  const a = canonicalTokens("alpha beta")
  const b = canonicalTokens("beta gamma")
  expect(jaccard(a, b)).toBe(Math.fround(1 / 3))
  expect(jaccard(b, a)).toBe(Math.fround(1 / 3))
  expect(jaccard(new Set(), new Set())).toBe(0)
})
