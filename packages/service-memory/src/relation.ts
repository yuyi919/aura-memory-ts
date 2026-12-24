// @aura-source src/relation.rs:L9-L27
import { lower } from "./generated/lexical-unicode.ts"

export const familyWeight = Math.fround(0.95)
export const projectWeight = Math.fround(0.92)
export const projectType = "belongs_to_project"

const patterns: readonly [string, string][] = [
  ["my brother", "family.brother"],
  ["my sister", "family.sister"],
  ["my mother", "family.mother"],
  ["my father", "family.father"],
  ["my mom", "family.mother"],
  ["my dad", "family.father"],
  ["my wife", "family.wife"],
  ["my husband", "family.husband"],
  ["my son", "family.son"],
  ["my daughter", "family.daughter"],
  ["my grandmother", "family.grandmother"],
  ["my grandfather", "family.grandfather"],
]

// @aura-source src/relation.rs:L227-L244
// char::to_lowercase can expand one scalar. Filter only after expansion.
export function normalizeRelationText(text: string) {
  let result = " "
  let space = true
  for (const character of text) {
    const point = character.codePointAt(0)
    const folded = point === undefined ? character : (lower[point] ?? character)
    for (const scalar of folded) {
      if (/[a-z0-9]/u.test(scalar)) {
        result += scalar
        space = false
      } else if (!space) {
        result += " "
        space = true
      }
    }
  }
  return space ? result : result + " "
}

// @aura-source src/relation.rs:L247-L262
export function detectFamilyRelation(content: string) {
  const text = normalizeRelationText(content)
  // Table order, including substring matches such as "my son" in "my song".
  return patterns.find(([phrase]) => text.includes(phrase))?.[1]
}

export function isFamilyRelationType(type: string) {
  return type.startsWith("family.")
}

export function isStructuralRelationType(type: string) {
  return type === projectType || isFamilyRelationType(type)
}
