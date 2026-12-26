import { expect, test } from "vite-plus/test"
import edgeOracle from "../../../fixtures/golden/phase-4/causal-edges.json" with { type: "json" }
import {
  extractCausalEdges,
  nodeIdFor,
  Topology,
  type CausalExtraction,
  type CausalWindow,
} from "../src/index.ts"
import { f32Hex, readF32 } from "./float-fixture.ts"

function windowOf(input: (typeof edgeOracle.cases)[number]["input"]): CausalWindow {
  const namespace = "one"
  const records = input.records.map((row) => ({
    ...row,
    namespace,
    content: row.id,
    tags: [],
    strength: 0.5,
    semanticType: "event",
  }))
  const links = input.links.map(({ connections, ...rest }) => ({
    ...rest,
    namespace,
    connections: connections.map(({ id, weightHex }) => ({ id, weight: readF32(weightHex) })),
  }))
  return { namespace, records, links }
}

function results({ edges, namespace, ambiguousPairs, ...counts }: CausalExtraction) {
  expect(namespace).toBe("one")
  expect(ambiguousPairs).toBe(0)
  return {
    ...counts,
    edges: edges.map(({ support, weight, timeGap, eventTime }) => ({
      ...support,
      weightHex: f32Hex(weight),
      timeGap,
      eventTime,
    })),
  }
}

for (const { input, expected, name } of edgeOracle.cases) {
  test("Rust causal edges " + name, () => {
    const group = windowOf(input)
    const graph = new Topology()
    for (const { a, b, weightHex } of input.topology)
      graph.connectBidirectional(nodeIdFor(a), nodeIdFor(b), readF32(weightHex))
    const topology = input.topology.length ? { namespace: group.namespace, graph } : undefined
    const actual = extractCausalEdges(group, topology)
    expect(results(actual)).toStrictEqual(expected)
    expect(
      extractCausalEdges(
        { ...group, records: group.records.toReversed(), links: group.links.toReversed() },
        topology,
      ),
    ).toStrictEqual(actual)
  })
}

for (const { input, expected, issue } of edgeOracle.observations) {
  test(issue + " uses the effect side consistently for asymmetric reciprocal weights", () => {
    expect(expected.weightsHex).toStrictEqual(["3e800000", "3f400000"])
    const group = windowOf(input)
    for (const links of [group.links, group.links.toReversed()]) {
      const result = extractCausalEdges({ ...group, links })
      expect(result.edges).toHaveLength(1)
      expect(result.edges[0]?.weight).toBe(0.75)
    }
  })
}
