import { expect, test } from "vite-plus/test"
import { NeighborMassFootprint, Topology } from "../src/index.ts"

test("zero strength still connects nodes and a threshold tie does not prune either direction", () => {
  const graph = new Topology()
  graph.connectBidirectional(1n, 2n, 0.25)
  graph.connectBidirectional(1n, 2n, 0.75)
  expect(graph.edgeWeight(2n, 1n)).toBe(0.25)
  expect(graph.weakenEdge(1n, 2n, 10, 0)).toBe(0)
  expect(graph.containsNode(2n)).toBe(true)
  expect(graph.tanimotoNeighbors(1n, 1n)).toBe(1)
  expect(graph.weightedNeighborOverlap(1n, 1n)).toBe(0)
  expect(graph.decayEdges(1, 2 ** -149)).toBe(2)
  expect(graph.nodeCount).toBe(0)
  expect(graph.edgeWeight(2n, 1n)).toBe(undefined)
  expect(graph.containsNode(1n)).toBe(false)
})

test("invalid parameters never partially mutate either direction", () => {
  const graph = new Topology()
  graph.connectBidirectional(9n, 10n, 0.5)
  for (const call of [
    () => graph.connectBidirectional(9n, 10n, 1 + 2 ** -23),
    () => graph.reinforceEdge(9n, 10n, Number.MAX_VALUE),
    () => graph.weakenEdge(9n, 10n, 0.2, Number.NaN),
    () => graph.decayEdges(0, 2),
    () => graph.mergeNodes(7n, 9n),
    () => graph.removeNode(2n ** 64n),
    () => graph.reinforceEdge(-1n, 10n, 0.1),
    () => graph.connectBidirectional(9n, 10n, -(2 ** -149)),
    () => Reflect.apply(graph.weakenEdge.bind(graph), null, [9n, 10n, "0", 1]),
    () => Reflect.apply(graph.connectBidirectional.bind(graph), null, [5, 6n, 1]),
    () => graph.edgeWeight(12n, -1n),
    () => graph.weightedNeighborOverlap(2n, 1n << 64n),
    () => graph.tanimotoNeighbors(-1n, 2n),
  ]) {
    expect(call).toThrow()
    expect(graph.edgeCount).toBe(2)
    expect(graph.edgeWeight(9n, 10n)).toBe(0.5)
    expect(graph.edgeWeight(10n, 9n)).toBe(0.5)
  }
})

test("conversions follow the f32 parameter boundary before checking range and pruning", () => {
  const graph = new Topology()
  graph.connectBidirectional(0n, 1n, 1 + 2 ** -24)
  expect(graph.edgeWeight(0n, 1n)).toBe(1)
  graph.connectBidirectional(0n, 2n, 2 ** -149)
  expect(graph.decayEdges(0.5, 0)).toBe(0)
  expect(graph.edgeWeight(0n, 2n)).toBe(0)
  graph.reinforceEdge(0n, 2n, Number.MIN_VALUE)
  expect(graph.weakenEdge(0n, 1n, 0.25, 0.25 + 2 ** -26)).toBe(0)
  expect(graph.edgeWeight(0n, 1n)).toBe(0.25)
})

test("outgoing edges reflect insertion order and are detached from graph state", () => {
  const graph = new Topology()
  for (const target of [100n, 3n, 10n]) graph.connectBidirectional(1n, target, 0.25)
  const old = graph.neighborEdges(1n)
  const first = old[0]
  if (!first) throw new Error("Missing first edge")
  Reflect.set(first, "target", 8n)
  Reflect.set(first, "weight", 1)
  Reflect.set(graph.neighborSet(1n), 0, 9n)
  Reflect.set(graph.sourceIds(), 0, 9n)
  expect(graph.sourceIds().map(String)).toStrictEqual(["1", "3", "10", "100"])
  expect(graph.neighborSet(1n).map(String)).toStrictEqual(["3", "10", "100"])
  expect(graph.neighborEdges(1n).map((e) => String(e.target))).toStrictEqual(["100", "3", "10"])
  expect(graph.edgeWeight(1n, 100n)).toBe(0.25)
  expect(graph.edgeWeight(1n, 8n)).toBe(undefined)
  graph.removeNode(100n)
  expect(old.length).toBe(3)
  expect(graph.neighborEdges(1n)).toHaveLength(2)
})

test("disjoint high-degree nodes have no exact overlap even after footprint saturation", () => {
  const graph = new Topology()
  const a = 1n << 63n,
    b = a + 1n
  for (let id = 0n; id < 500n; id++) {
    graph.connectBidirectional(a, id, 1)
    graph.connectBidirectional(b, id + 2000n, 1)
  }
  const x = new NeighborMassFootprint(graph.neighborSet(a))
  const y = new NeighborMassFootprint(graph.neighborSet(b))
  expect(x.overlap(y)).toBe(1)
  expect(graph.tanimotoNeighbors(a, b)).toBe(0)
  expect(graph.weightedNeighborOverlap(b, a)).toBe(0)
})

test("rewiring any existing pair on every simple four-node graph preserves maximal symmetric evidence", () => {
  const vertices = [0n, 1n, 2n, 3n]
  const pairs = vertices.flatMap((a) => vertices.filter((b) => a < b).map((b) => ({ a, b })))
  let checked = 0
  for (let mask = 0; mask < 64; mask++) {
    for (const keep of vertices)
      for (const remove of vertices) {
        if (keep === remove) continue
        const graph = new Topology()
        const matrix = new Map<string, number>()
        const key = (a: bigint, b: bigint) => String(a) + "/" + String(b)
        pairs.forEach(({ a, b }, i) => {
          if (!(mask & (1 << i))) return
          const weight = ((i * 3 + mask) % 5) / 4
          graph.connectBidirectional(a, b, weight)
          const x = a === remove ? keep : a,
            y = b === remove ? keep : b
          if (x === y) return
          const best = Math.max(matrix.get(key(x, y)) ?? 0, weight)
          matrix.set(key(x, y), best)
          matrix.set(key(y, x), best)
        })
        if (!graph.containsNode(keep) || !graph.containsNode(remove)) continue
        graph.mergeNodes(keep, remove)
        checked++
        expect(graph.containsNode(remove)).toBe(false)
        expect(graph.edgeCount).toBe(matrix.size)
        for (const a of vertices)
          for (const b of vertices) expect(graph.edgeWeight(a, b)).toBe(matrix.get(key(a, b)))
      }
  }
  expect(checked).toBe(600)
})

test("empty, removed, pruned and merged nodes all have empty adjacency", () => {
  const graph = new Topology()
  const absent = (id: bigint) => {
    expect(graph.containsNode(id)).toBe(false)
    expect(graph.neighborEdges(id)).toStrictEqual([])
    expect(graph.neighborSet(id)).toStrictEqual([])
    expect(graph.edgeWeight(id, 4n)).toBe(undefined)
    expect(graph.tanimotoNeighbors(id, 4n)).toBe(0)
    expect(graph.weightedNeighborOverlap(4n, id)).toBe(0)
  }
  absent(1n)
  graph.connectBidirectional(1n, 4n, 1)
  graph.connectBidirectional(2n, 4n, 0.5)
  graph.connectBidirectional(3n, 4n, 0.25)
  graph.removeNode(1n)
  absent(1n)
  graph.mergeNodes(2n, 3n)
  absent(3n)
  graph.decayEdges(0.25, 0.5)
  absent(2n)
  absent(4n)
})
