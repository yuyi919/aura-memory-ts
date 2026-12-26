import source from "../../../fixtures/golden/phase-4/semantic-duplicates.json" with { type: "json" }
import { expect, test } from "vite-plus/test"
import { SemanticSynonyms } from "../src/index.ts"

const distinct = new Map([
  ["default-repeated", "Car auto automobile vehicle coach"],
  ["case-alias", "DOG hound"],
  ["repeated-peer", "alpha beta gamma"],
  ["overlap", "alpha beta gamma"],
  ["self-pair", "A b"],
  ["reverse-pair", "a b c"],
])

for (const { input, expected, name } of source.cases) {
  test("preserve distinct neighbors under quota — " + name, () => {
    const dictionary = input.defaults ? new SemanticSynonyms() : new SemanticSynonyms([])
    for (const group of input.groups) dictionary.addGroup(group)
    for (const [a, b] of input.pairs) {
      if (a === undefined || b === undefined) throw new Error("Incomplete pair")
      dictionary.addPair(a, b)
    }
    const words = dictionary.getSynonyms(input.word)
    expect(new Set(words).size).toBe(words.length)
    expect(words.includes(input.word.toLowerCase())).toBe(false)
    const text = dictionary.expandText(input.word, input.limit)
    expect(text).toBe(distinct.get(name))
    expect(text === expected.expanded).toBe(false)
  })
}

test("additions and returned lists cannot change other instances or the caller's groups", () => {
  const first = new SemanticSynonyms()
  const second = new SemanticSynonyms()
  first.addPair("car", "coach")
  expect(first.expandText("car", 9)).toBe("car auto automobile vehicle coach")
  expect(second.expandText("car", 9)).toBe("car auto automobile vehicle")
  const ids = ["好", "great", "좋은"]
  const custom = new SemanticSynonyms([ids])
  ids[0] = "removed"
  Reflect.set(custom.words(), 0, "changed")
  Reflect.set(custom.getSynonyms("好"), 0, "changed")
  expect(custom.getSynonyms("好")).toStrictEqual(["great", "좋은"])
  expect(custom.words()).toStrictEqual(["great", "好", "좋은"])
  expect(custom.size).toBe(3)
})

test("identity is reflexive without consuming quota, and neighbors do not form a transitive ring", () => {
  const dict = new SemanticSynonyms([])
  dict.addPair("A", "a")
  expect(dict.size).toBe(1)
  expect(dict.areSynonyms("A", "a")).toBe(true)
  expect(dict.getSynonyms("a")).toStrictEqual([])
  dict.addPair("A", "B")
  dict.addPair("B", "C")
  dict.addGroup(["b", "a", "A"])
  expect(dict.areSynonyms("A", "C")).toBe(false)
  expect(dict.expandText("A A C", 1)).toBe("A b A b C b")
  expect(dict.expandText("  A\u0085A\ta  ", 0)).toBe("A A a")
})

test("preserve UTF-8 key order, word-internal whitespace and Rust trim behavior", () => {
  const dict = new SemanticSynonyms([
    ["\u{10000}", "\ue000", "a"],
    ["x", "one two", "end\u0085"],
  ])
  expect(dict.words().slice(-2)).toStrictEqual(["\ue000", "\u{10000}"])
  expect(dict.expandText("x", 4)).toBe("x one two end")
  expect(dict.expandText("one two", 4)).toBe("one two")
  expect(dict.getSynonyms("one two")).toStrictEqual(["x", "end\u0085"])
})

test("a large group and its reversed copy retain one direct neighborhood", () => {
  const labels = Array.from({ length: 8192 }, (_, i) => "n" + i)
  const dict = new SemanticSynonyms([labels, labels.toReversed()])
  expect(dict.size).toBe(labels.length)
  expect(dict.expandText("n1", 3)).toBe("n1 n0 n2 n3")
  expect(dict.getSynonyms("n1")).toHaveLength(labels.length - 1)
})

test("invalid groups do not partially register or read indexed accessors", () => {
  const dictionary = new SemanticSynonyms([])
  let reads = 0
  const changed = ["a", "b"]
  Object.defineProperty(changed, 1, {
    get() {
      reads++
      return "c"
    },
  })
  const sparse: string[] = []
  sparse.length = 2
  for (const group of [["a", " "], ["a", "b", "\ud800"], changed, sparse]) {
    expect(() => dictionary.addGroup(group)).toThrow()
    expect(dictionary.isEmpty()).toBe(true)
  }
  expect(reads).toBe(0)
  for (const limit of [NaN, Infinity, -1, 0.5, 2 ** 53])
    expect(() => dictionary.expandText("word", limit)).toThrow()
  expect(() => dictionary.expandText("\ud800", 1)).toThrow()
  expect(() => dictionary.getSynonyms("\ud800")).toThrow()
  expect(() => dictionary.areSynonyms("a", "\ud800")).toThrow()
  expect(() => dictionary.addPair("ok", "\u0085")).toThrow()
  expect(dictionary.isEmpty()).toBe(true)
})
