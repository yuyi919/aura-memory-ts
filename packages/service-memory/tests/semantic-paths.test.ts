import { expect, test } from "vite-plus/test"
import paths from "../../../fixtures/golden/phase-4/semantic-paths.json" with { type: "json" }
import { ConceptHierarchy } from "../src/index.ts"

for (const { name, input, issue, expected } of paths.cases) {
  test("a depth limit is a bound on shortest distance — " + name, () => {
    const graph = input.defaults ? new ConceptHierarchy() : new ConceptHierarchy([])
    for (const [a, b] of input.edges) {
      if (!a || !b) throw new Error("Invalid edge")
      if (input.down) graph.addRelation(b, a)
      else graph.addRelation(a, b)
    }
    const { root, depth, down, target } = input
    const found = down ? graph.getDescendants(root, depth) : graph.getAncestors(root, depth)
    expect(new Set(found).size).toBe(found.length)
    const first = [...new Set(expected.result)]
    expect(found.slice(0, first.length)).toStrictEqual(first)
    if (issue === "UP-034") {
      expect(first.length < expected.result.length).toBe(true)
      expect(found).toStrictEqual(first)
      if (!input.defaults) expect(found).toStrictEqual(["b", "d", "c"])
    } else {
      expect(expected.result.includes(target)).toBe(false)
      expect(found.includes(target)).toBe(true)
      expect(expected.related).toBe(down)
      if (!input.defaults) expect(found).toStrictEqual(["x", "b", "c", "d"])
    }
    const child = down ? target : root
    const parent = down ? root : target
    expect(graph.isA(child, parent, depth)).toBe(found.includes(target))
    const reverse = down ? graph.getAncestors(target, depth) : graph.getDescendants(target, depth)
    expect(reverse.includes(root)).toBe(found.includes(target))
  })
}

test("all thirteen default descendants three edges from object survive shorter paths", () => {
  const graph = new ConceptHierarchy()
  const view = graph.getDescendants("object", 3)
  const leaves = [
    "car",
    "truck",
    "airplane",
    "helicopter",
    "boat",
    "ship",
    "laptop",
    "desktop",
    "smartphone",
    "keyboard",
    "mouse",
    "printer",
    "monitor",
  ]
  expect(view).toHaveLength(32)
  expect(view.slice(-13)).toStrictEqual(leaves)
  for (const leaf of leaves) {
    expect(graph.isA(leaf, "object", 3)).toBe(true)
    expect(graph.isA(leaf, "object", 2)).toBe(false)
    expect(graph.getDescendants("object", 2).includes(leaf)).toBe(false)
  }
})

test("all three-vertex directed graphs, including loops, agree with bounded path composition", () => {
  const keys = ["a", "b", "c"]
  const edges = keys.flatMap((a) => keys.map((b) => [a, b] as const))
  for (let mask = 0; mask < 512; mask++) {
    const graph = new ConceptHierarchy([])
    const links = edges.filter((_, i) => mask & (1 << i))
    for (const [a, b] of links) graph.addRelation(a, b)
    for (const root of keys) {
      for (const up of [true, false]) {
        const known = new Set([root])
        for (let depth = 0; depth <= 3; depth++) {
          const result = up ? graph.getAncestors(root, depth) : graph.getDescendants(root, depth)
          if (
            result.length !== known.size - 1 ||
            new Set(result).size !== result.length ||
            result.some((key) => key === root || !known.has(key))
          )
            throw new Error(JSON.stringify({ mask, root, depth, up, result, known: [...known] }))
          const before = new Set(known)
          for (const [a, b] of links) if (before.has(up ? a : b)) known.add(up ? b : a)
        }
      }
    }
  }
})

test("very deep chains are stack safe and cycles do not reintroduce the query", () => {
  const words = Array.from({ length: 16384 }, (_, i) => "x" + i)
  const graph = new ConceptHierarchy([words])
  graph.addRelation("x16383", "X0")
  const ancestors = graph.getAncestors("x0", Number.MAX_SAFE_INTEGER)
  expect(ancestors).toHaveLength(16383)
  expect(ancestors.at(-1)).toBe("x16383")
  expect(graph.getDescendants("X0", 3)).toStrictEqual(["x16383", "x16382", "x16381"])
  expect(graph.expandUpward("X0 x0", 2)).toBe("X0 x1 x2 x0 x1 x2")
})

test("new relationships preserve old order and all returned arrays are independent copies", () => {
  const chain = ["DOG", "mammal", "animal"]
  const graph = new ConceptHierarchy([chain])
  chain[1] = "wrong"
  Reflect.set(graph.getParents("dog"), 0, "wrong")
  Reflect.set(graph.getChildren("mammal"), 0, "wrong")
  Reflect.set(graph.getAncestors("DOG", 2), 0, "wrong")
  graph.addRelation("dog", "Mammal")
  graph.addRelation("dog", "pet")
  expect(graph.getAncestors("dog", 2)).toStrictEqual(["mammal", "animal", "pet"])
  expect(graph.getChildren("MAMMAL")).toStrictEqual(["dog"])
  expect(new ConceptHierarchy().getParents("dog")).toStrictEqual(["mammal"])
})

test("input and depth validation precede mutation or reflexive equality", () => {
  const graph = new ConceptHierarchy([])
  const chain = ["a", "b", "c"]
  let reads = 0
  Object.defineProperty(chain, 2, {
    get() {
      reads++
      return "c"
    },
  })
  for (const list of [chain, ["a", "b", ""], ["a", "b", "\ud800"]]) {
    expect(() => graph.addChain(list)).toThrow()
    expect(graph.size).toBe(0)
  }
  expect(reads).toBe(0)
  for (const depth of [NaN, -1, 0.5, Infinity, 2 ** 53]) {
    expect(() => graph.isA("dog", "dog", depth)).toThrow()
    expect(() => graph.expandUpward("", depth)).toThrow()
    expect(() => graph.expandDownward("dog", depth)).toThrow()
    expect(() => graph.getAncestors("dog", depth)).toThrow()
    expect(() => graph.getDescendants("animal", depth)).toThrow()
  }
  expect(() => graph.addRelation("a", " ")).toThrow()
  expect(() => graph.getChildren("\udfff")).toThrow()
  expect(graph.isEmpty()).toBe(true)
})
