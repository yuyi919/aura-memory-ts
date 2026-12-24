import { expect, test } from "vite-plus/test"
import golden from "../../../fixtures/golden/phase-2/walk.json" with { type: "json" }
import type { Hit } from "../src/generated/memory.ts"
import { causalWalk, graphWalk, type WalkNode } from "../src/walk.ts"

const pairs = (hits: readonly Hit[]) => hits.map(({ record, score }) => [record.id, score])

function view(input: (typeof golden.cases)[number]["input"]) {
  const nodes = new Map<string, WalkNode>()
  for (const { id, content, namespace, strength, connections, causedById } of input.records) {
    if (namespace !== golden.namespace) continue
    nodes.set(id, {
      record: { id, content, namespace },
      strength,
      connections: new Map(connections.map(({ id, weight }) => [id, weight])),
      ...(causedById === null ? {} : { causedById }),
    })
  }
  const seeds = input.seeds.map(([id, score]) => {
    const node = typeof id === "string" && nodes.get(id)
    if (!node || typeof score !== "number") throw new Error("Invalid walk seed")
    return { record: node.record, score }
  })
  return { nodes, seeds }
}

test("the walk fixture covers both traversal stages", () => {
  expect(golden.cases.map(({ name }) => name)).toStrictEqual([
    "same-hop-best",
    "inclusive-cutoff",
    "two-hop-ties",
    "global-budget",
    "causal-depth",
    "causal-first-path",
    "causal-stops",
    "graph-then-cause",
    "empty",
  ])
})

test.each(golden.cases)(
  "matches both ordered Rust walks exactly for $name",
  ({ input, expected }) => {
    const { nodes, seeds } = view(input)
    // In same-hop-best the second edge to shared (0.9) must supersede the first (0.2).
    const graph = graphWalk(seeds, nodes, golden.minStrength)
    expect(pairs(graph)).toStrictEqual(expected.graph)
    const causal = causalWalk(graph, nodes, golden.minStrength)
    expect(pairs(causal)).toStrictEqual(expected.causal)
    expect(pairs(graph)).toStrictEqual(expected.graph)
    expect({ nodes, seeds }).toStrictEqual(view(input))
  },
)
