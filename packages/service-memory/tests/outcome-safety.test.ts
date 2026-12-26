import { expect, test } from "vite-plus/test"
import { countOutcomeSignals, parseOutcome, recordOutcomeSignals } from "../src/index.ts"

const neutral = { tags: ["bad", "failure", "refuted", "positive", "成功"], semanticType: "fact" }

test("words cannot infer polarity or override contradictory evidence", () => {
  expect(recordOutcomeSignals(neutral)).toStrictEqual({ positive: 0, negative: 0 })
  const mixed = Object.freeze({
    tags: Object.freeze(["consequence-support", "consequence-refute", "consequence-support"]),
    semanticType: "contradiction",
    metadataOutcome: " negative ",
  })
  expect(countOutcomeSignals([mixed, neutral])).toStrictEqual({ positive: 2, negative: 4 })
  expect(recordOutcomeSignals(mixed)).toStrictEqual({ positive: 2, negative: 4 })
})

test("ASCII polarity uses Rust whitespace, with no locale or invisible normalization", () => {
  for (const cp of [
    9,
    10,
    11,
    12,
    13,
    32,
    0x85,
    0xa0,
    0x1680,
    ...Array.from({ length: 11 }, (_, i) => 0x2000 + i),
    0x2028,
    0x2029,
    0x202f,
    0x205f,
    0x3000,
  ]) {
    const space = String.fromCodePoint(cp)
    expect(parseOutcome(space + "NeGaTiVe" + space)).toBe("negative")
  }
  for (const label of [
    "\ufeffpositive",
    "po\u200dsitive",
    "positive\u180e",
    "poſitive",
    "POSİTIVE",
    "ＰＯＳＩＴＩＶＥ",
    "positive\0",
    "pass",
  ]) {
    expect(parseOutcome(label)).toBe(undefined)
  }
})

test("malformed projections and invalid Unicode cannot silently become neutral evidence", () => {
  for (const row of [
    null,
    {},
    { ...neutral, tags: ["bad", 1] },
    { ...neutral, tags: "consequence-refute" },
    { ...neutral, metadataOutcome: null },
    { ...neutral, metadataOutcome: undefined },
    { ...neutral, semanticType: "\ud800" },
    { ...neutral, tags: ["\udfff"] },
    { ...neutral, metadataOutcome: "negative\ud800" },
    { ...neutral, content: "success" },
    Object.assign(Object.create({ metadataOutcome: "positive" }), neutral) as unknown,
  ]) {
    expect(() => Reflect.apply(recordOutcomeSignals, null, [row])).toThrow()
    expect(() => Reflect.apply(countOutcomeSignals, null, [[neutral, row]])).toThrow()
  }
  expect(() => parseOutcome("\udfff")).toThrow()
  expect(() => Reflect.apply(parseOutcome, null, [{}])).toThrow()
})

test("sparse arrays and list accessors are never evaluated as evidence", () => {
  let reads = 0
  const items = Object.defineProperty([""], 0, {
    get() {
      reads++
      return "consequence-support"
    },
  })
  const rows = Object.defineProperty([neutral], 0, {
    get() {
      reads++
      return neutral
    },
  })
  expect(() => recordOutcomeSignals({ ...neutral, tags: items })).toThrow()
  const sparse: never[] = []
  sparse.length = 1
  expect(() => recordOutcomeSignals({ ...neutral, tags: sparse })).toThrow()
  expect(() => countOutcomeSignals(sparse)).toThrow()
  expect(() => countOutcomeSignals(rows)).toThrow()
  expect(reads).toBe(0)
})

test("tag data is captured before a getter can mutate the evidence", () => {
  const tags = ["consequence-refute"]
  const input = {
    get semanticType() {
      tags.length = 0
      return "fact"
    },
    tags,
  }
  expect(recordOutcomeSignals(input)).toStrictEqual({ positive: 0, negative: 1 })
})
