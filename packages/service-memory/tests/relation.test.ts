// @aura-aligned src/relation.rs
import corpus from "../../../fixtures/golden/phase-2/relation.json" with { type: "json" }
import { expect, test } from "vite-plus/test"
import {
  detectFamilyRelation,
  familyWeight,
  isFamilyRelationType,
  isStructuralRelationType,
  normalizeRelationText,
  projectType,
  projectWeight,
} from "../src/relation.ts"

test("the complete set of relation rules and f32 constants is represented", () => {
  expect(corpus.cases).toHaveLength(55)
  expect(corpus.types).toHaveLength(21)
  expect({ family: familyWeight, project: projectWeight }).toStrictEqual(corpus.weights)
  expect(projectType).toBe(corpus.projectType)
})

test.each(corpus.cases)(
  "matches Rust normalization and table precedence %#",
  ({ input, expected }) => {
    expect(normalizeRelationText(input)).toBe(expected.normalized)
    expect(detectFamilyRelation(input) ?? null).toBe(expected.family)
  },
)

test.each(corpus.types)("keeps structural predicates literal %#", ({ input, expected }) => {
  expect(isFamilyRelationType(input)).toBe(expected.family)
  expect(isStructuralRelationType(input)).toBe(expected.structural)
})

test("the earliest table entry wins, even inside a longer word", () => {
  expect(detectFamilyRelation("My mom, my sister, my brother")).toBe("family.brother")
  expect(detectFamilyRelation("My song")).toBe("family.son")
  expect(normalizeRelationText("Kİ—A")).toBe(" ki a ")
  expect(normalizeRelationText("中文")).toBe(" ")
})
