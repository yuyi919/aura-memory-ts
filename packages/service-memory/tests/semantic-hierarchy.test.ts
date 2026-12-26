import { expect, test } from "vite-plus/test"
import truth from "../../../fixtures/golden/phase-4/semantic-hierarchy.json" with { type: "json" }
import { ConceptHierarchy } from "../src/index.ts"

test("all direct parents and children match the public Rust default graph, in order", () => {
  const graph = new ConceptHierarchy()
  expect(graph.size).toBe(120)
  expect(truth.entries).toHaveLength(graph.size)
  let count = 0
  for (const { word, parents, children } of truth.entries) {
    expect(graph.getParents(word)).toStrictEqual(parents)
    expect(graph.getChildren(word)).toStrictEqual(children)
    count += parents.length
  }
  expect(count).toBe(116)
})

for (const { name, input, expected } of truth.cases) {
  test("Rust concept hierarchy — " + name, () => {
    const graph = input.defaults ? new ConceptHierarchy() : new ConceptHierarchy([])
    for (const chain of input.chains) graph.addChain(chain)
    for (const [a, b] of input.pairs) {
      if (a === undefined || b === undefined) throw new Error("Missing concept endpoint")
      graph.addRelation(a, b)
    }
    expect({
      parents: graph.getParents(input.word),
      children: graph.getChildren(input.word),
      ancestors: graph.getAncestors(input.word, input.depth),
      descendants: graph.getDescendants(input.word, input.depth),
      upward: graph.expandUpward(input.text, input.depth),
      downward: graph.expandDownward(input.text, input.depth),
      related: graph.isA(input.word, input.other, input.depth),
      size: graph.size,
      empty: graph.isEmpty(),
    }).toStrictEqual(expected)
  })
}
