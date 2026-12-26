import { expect, test } from "vite-plus/test"
import { SalienceScorer } from "../src/index.ts"

const scorer = new SalienceScorer()

test("an absent context is neutral, a known zero eliminates geometric resonance", () => {
  const sentence = "Hello world"
  const none = { intensity: 0, entropy: 1, resonance: 1, total: 1.25 }
  expect(scorer.computeSalience(sentence)).toStrictEqual(none)
  expect(scorer.computeSalience(sentence, [])).toStrictEqual(none)
  expect(scorer.computeSalience(sentence, [1, 1])).toStrictEqual(none)
  for (const context of [[0], [0, 0], [0, 0.125], [1, 0], [-0]]) {
    expect(scorer.computeSalience(sentence, context)).toStrictEqual({
      ...none,
      resonance: 0,
      total: 0.75,
    })
  }
  expect(scorer.computeSalience(sentence, [0.25, 1])).toStrictEqual({
    ...none,
    resonance: 0.5,
    total: 1,
  })
  expect(scorer.computeSalience(sentence)).toStrictEqual(none)
})

test("the supplied weights control the total without clipping a component", () => {
  const weights = { alpha: 0, beta: 0, gamma: 4 }
  const custom = new SalienceScorer(weights)
  weights.gamma = 0
  const result = custom.computeSalience("danger ".repeat(10), [1, 0.25])
  expect(result).toStrictEqual({ intensity: 30, entropy: 0, resonance: 0.5, total: 5 })
  expect(scorer.computeSalience("danger ".repeat(10)).total).toBe(10)
  expect(new SalienceScorer({ alpha: -1, beta: -1, gamma: -0 }).computeSalience("").total).toBe(-0)
  expect(new SalienceScorer({ alpha: -1, beta: 0, gamma: 0 }).computeSalience("danger").total).toBe(
    0,
  )
})

test("invalid or missing evidence cannot masquerade as absent context", () => {
  for (const invalid of [-Number.MIN_VALUE, 1 + Number.EPSILON, NaN, Infinity, -1]) {
    expect(() => scorer.computeSalience("", [0, invalid])).toThrow()
  }
  for (const context of [null, "", {}, Array<number>(2), [undefined], ["1"]]) {
    // @ts-expect-error reject invalid context from JS callers
    expect(() => scorer.computeSalience("", context)).toThrow()
  }
  for (const weight of [NaN, Number.MAX_VALUE, Infinity]) {
    expect(() => new SalienceScorer({ alpha: weight, beta: 0, gamma: 0 })).toThrow()
  }
  expect(() =>
    new SalienceScorer({ alpha: 3.4e38, beta: -3.40282347e38, gamma: 1 }).computeSalience(
      "danger b c",
    ),
  ).toThrow()
  for (const text of [undefined, 1, "\ud800"]) {
    for (const method of ["computeSalience", "scoreText", "isSafetyCritical"] as const) {
      // @ts-expect-error reject invalid text from JS callers
      expect(() => scorer[method](text)).toThrow()
    }
  }
})

test("word boundaries follow the pinned regex version, not the host or BM25", () => {
  for (const text of ["Key", "ſecret", "🔑key", "key\u{11db0}"])
    expect(scorer.isSafetyCritical(text)).toBe(true)
  for (const text of ["\u0301key", "key\u200c", "key\u203f", "密key", "key9"])
    expect(scorer.isSafetyCritical(text)).toBe(false)
  expect(scorer.computeSalience("І Я i").intensity).toBe(1)
  expect(scorer.scoreText("I")).toBe(1.5)
  expect(scorer.scoreText("İ")).toBe(0.5)
  expect(scorer.scoreText("born")).toBe(0.5)
  expect(scorer.computeSalience("born").intensity).toBe(1)
  expect(scorer.computeSalience("a\ufeffb").entropy).toBe(0)
  expect(scorer.computeSalience("a\u0085b").entropy).toBe(1)
})

test("deterministic accumulation keeps first-appearance order and f32 rounding", () => {
  for (let repeat = 0; repeat < 16; repeat++) {
    expect(scorer.computeSalience("a b c d d").entropy).toBe(0.9609639644622803)
    expect(scorer.computeSalience("d d a b c").entropy).toBe(0.960964024066925)
  }
  expect(scorer.computeSalience("a b b").entropy).toBe(0.9182958006858826)
  expect(scorer.computeSalience("", [0.0957, 1]).resonance).toBe(0.30935418605804443)
})

test("a one-step error in the geometric mean cannot cross the hundredth boundary", () => {
  const similarities = Array<number>(86).fill(1)
  similarities[0] = 8.194853125403556e-20
  const custom = new SalienceScorer({ alpha: 0, beta: 0, gamma: 0.023337997496128082 })
  const result = custom.computeSalience("", similarities)
  expect(result.resonance).toBe(0.599880039691925)
  expect(result.total).toBe(Math.fround(0.03))
})
