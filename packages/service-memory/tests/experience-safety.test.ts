import { expect, test } from "vite-plus/test"
import {
  compareExperienceClaim,
  describeExperienceSource,
  inspectGeneratedClaim,
  ExperienceThresholds,
  type GeneratedClaimInput,
} from "../src/index.ts"

const original = "The north gate of the orchard opens to visitors every Monday at 9 AM"
const row = Object.freeze({ namespace: "lab", content: original, id: "north", pinned: true })
const sample: GeneratedClaimInput = {
  certainty: "asserted",
  level: 4,
  contradictsRecordedBelief: true,
}

for (const changed of [
  original.replace("9 AM", "8 AM"),
  original.replace("opens", "never opens"),
  "It is incorrect that " + original,
]) {
  test("strong lexical overlap cannot confirm a change — " + changed, () => {
    const signal = compareExperienceClaim("lab", changed, row)
    expect(signal.band).toBe("high")
    expect(Object.keys(signal).sort()).toStrictEqual(["band", "similarity"])
    expect(inspectGeneratedClaim(sample)).toStrictEqual({
      baseConfidence: 0.5,
      confidence: 0.5,
      level: 3,
      passesContradictionGuard: false,
      volatilityDelta: Math.fround(0.15),
    })
    expect(row).toStrictEqual({ namespace: "lab", content: original, id: "north", pinned: true })
  })
}

test("a mismatched namespace is rejected before reading the other record's content", () => {
  let accessed = false
  const foreign = {
    namespace: "other",
    get content() {
      accessed = true
      return original
    },
  }
  expect(() => compareExperienceClaim("lab", original, foreign)).toThrow()
  expect(accessed).toBe(false)
  expect(() =>
    compareExperienceClaim("lab", original, { namespace: "Lab", content: original }),
  ).toThrow()
  const inherited = { ...row }
  Object.setPrototypeOf(inherited, row)
  Reflect.deleteProperty(inherited, "namespace")
  expect(() => compareExperienceClaim("lab", original, inherited)).toThrow()
})

test("case variants on either side share one encoding path", () => {
  const upper = original.toUpperCase()
  const lower = original.toLowerCase()
  const expected = { similarity: 1, band: "high" }
  expect(compareExperienceClaim("lab", upper, row)).toStrictEqual(expected)
  expect(compareExperienceClaim("lab", lower, { ...row, content: upper })).toStrictEqual(expected)
})

test("source defaults and model certainty have distinct meanings", () => {
  expect(describeExperienceSource("human_statement").baseConfidence).toBe(Math.fround(0.9))
  expect(inspectGeneratedClaim({ ...sample, certainty: "hearsay" }).baseConfidence).toBe(
    Math.fround(0.3),
  )
  expect(inspectGeneratedClaim({ ...sample, confidence: 1 }).confidence).toBe(Math.fround(0.7))
  expect(inspectGeneratedClaim({ ...sample, confidence: 0 }).confidence).toBe(0)
  expect(Object.isFrozen(ExperienceThresholds)).toBe(true)
})

test("bad ranges and implicit contradiction flags cannot pass the guard", () => {
  for (const value of [-Number.MIN_VALUE, 1.00001, NaN, Infinity, -Infinity]) {
    expect(() => inspectGeneratedClaim({ ...sample, confidence: value })).toThrow()
  }
  for (const level of [0, 1.5, 5, NaN, Infinity]) {
    expect(() => inspectGeneratedClaim({ ...sample, level })).toThrow()
  }
  const inherited = { ...sample }
  Object.setPrototypeOf(inherited, { contradictsRecordedBelief: false })
  Reflect.deleteProperty(inherited, "contradictsRecordedBelief")
  expect(() => inspectGeneratedClaim(inherited)).toThrow()
  const confidence = { ...sample }
  Object.setPrototypeOf(confidence, { confidence: 1 })
  expect(() => inspectGeneratedClaim(confidence)).toThrow()
  const injected = { ...sample, allowStore: true }
  expect(() => inspectGeneratedClaim(injected)).toThrow()
})

test("malformed inputs cannot yield similarity", () => {
  for (const bad of ["", "  ", "\u0085", "\ud800"]) {
    expect(() => compareExperienceClaim("lab", bad, row)).toThrow()
    expect(() => compareExperienceClaim("lab", original, { ...row, content: bad })).toThrow()
    expect(() => compareExperienceClaim(bad, original, { ...row, namespace: bad })).toThrow()
  }
})

test("a live contradiction flag is read exactly once and cannot flip mid-assessment", () => {
  let reads = 0
  const result = inspectGeneratedClaim({
    ...sample,
    get contradictsRecordedBelief() {
      return ++reads === 1
    },
  })
  expect([reads, result.passesContradictionGuard, result.volatilityDelta]).toStrictEqual([
    1,
    false,
    Math.fround(0.15),
  ])
})

test("previewing a generated claim grants no write or namespace authority", () => {
  const decision = inspectGeneratedClaim({ ...sample, contradictsRecordedBelief: false })
  expect(decision).toStrictEqual({
    baseConfidence: 0.5,
    confidence: 0.5,
    level: 3,
    passesContradictionGuard: true,
    volatilityDelta: 0,
  })
  const forged = { ...sample, namespace: "default", freeze: false }
  expect(() => inspectGeneratedClaim(forged)).toThrow()
})
