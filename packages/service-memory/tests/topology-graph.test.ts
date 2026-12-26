import { expect, test } from "vite-plus/test"
import standard from "../../../fixtures/golden/phase-4/topology-graph.json" with { type: "json" }
import ordered from "../../../fixtures/golden/phase-4/topology-order.json" with { type: "json" }
import { Topology } from "../src/index.ts"

function f32(raw: string) {
  if (!/^[0-9a-f]{8}$/u.test(raw)) throw new Error("Invalid f32 bits")
  const view = new DataView(new ArrayBuffer(4))
  view.setUint32(0, Number.parseInt(raw, 16))
  return view.getFloat32(0)
}

function bits(value: number) {
  const view = new DataView(new ArrayBuffer(4))
  view.setFloat32(0, value)
  expect(view.getFloat32(0)).toBe(value)
  return view.getUint32(0).toString(16).padStart(8, "0")
}

const nodeHex = (value: bigint) => "0x" + value.toString(16).padStart(16, "0")
function snapshot(graph: Topology) {
  return graph.sourceIds().map((id) => ({
    id: nodeHex(id),
    neighbors: graph.neighborSet(id).map(nodeHex),
    edges: graph
      .neighborEdges(id)
      .map(({ target, weight }) => ({ target: nodeHex(target), weightHex: bits(weight) })),
  }))
}

type Step = (typeof standard.cases)[number]["input"]["steps"][number]
function applyStep(graph: Topology, step: Step) {
  const a = BigInt(step.a),
    b = BigInt(step.b),
    x = f32(step.x),
    y = f32(step.y)
  const before = snapshot(graph)
  try {
    switch (step.op) {
      case "connect":
        graph.connectBidirectional(a, b, x)
        return "ok"
      case "reinforce":
        graph.reinforceEdge(a, b, x)
        return "ok"
      case "weaken":
        return String(graph.weakenEdge(a, b, x, y))
      case "decay":
        return String(graph.decayEdges(x, y))
      case "remove":
        return String(graph.removeNode(a))
      case "merge":
        graph.mergeNodes(a, b)
        return "ok"
      default:
        throw new Error("Unknown graph operation")
    }
  } catch (error) {
    if (!(error instanceof TypeError || error instanceof RangeError)) throw error
    expect(snapshot(graph)).toStrictEqual(before)
    return "err"
  }
}

for (const { name, input, expected } of standard.cases) {
  test("Rust topology — " + name, () => {
    const graph = new Topology()
    const outcomes = input.steps.map((step) => applyStep(graph, step))
    const a = BigInt(input.left),
      b = BigInt(input.right)
    expect({
      outcomes,
      nodeCount: graph.nodeCount,
      edgeCount: graph.edgeCount,
      rows: snapshot(graph),
      tanimotoHex: bits(graph.tanimotoNeighbors(a, b)),
      weightedHex: bits(graph.weightedNeighborOverlap(a, b)),
    }).toStrictEqual(expected)
    for (const row of expected.rows) {
      const source = BigInt(row.id)
      expect(graph.containsNode(source)).toBe(true)
      for (const { target, weightHex } of row.edges) {
        expect(graph.edgeWeight(source, BigInt(target))).toBe(f32(weightHex))
        expect(graph.edgeWeight(BigInt(target), source)).toBe(f32(weightHex))
      }
    }
  })
}

for (const { name, input, expected } of ordered.cases) {
  test("Rust weighted accumulation by numeric node ID — " + name, () => {
    for (const entries of [input.neighbors, input.neighbors.toReversed()]) {
      const graph = new Topology()
      for (const entry of entries) {
        const id = BigInt(entry.id)
        graph.connectBidirectional(1n, id, f32(entry.left))
        graph.connectBidirectional(2n, id, f32(entry.right))
      }
      expect(bits(graph.weightedNeighborOverlap(1n, 2n))).toBe(expected.weightedHex)
      expect(bits(graph.weightedNeighborOverlap(2n, 1n))).toBe(expected.weightedHex)
    }
  })
}

test("the original order-dependent results remain separate from fixed-order examples", () => {
  const example = ordered.observations.find((row) => row.issue === "UP-038")
  expect(example?.input).toStrictEqual(
    ordered.cases.find((row) => row.name === "large-first")?.input,
  )
  expect(example?.expected.originalHex).toStrictEqual(["3eaaaaab", "3eaaaaac"])
})
