import { expect, test } from "vite-plus/test"
import {
  extractCausalEdges,
  scoreCausalPattern,
  nodeIdFor,
  Topology,
  type CausalRecord,
  type CausalWindow,
  type CausalLinks,
} from "../src/index.ts"

const item = (id: string, createdAt: number): CausalRecord => ({
  id,
  namespace: "lab",
  createdAt,
  content: id,
  tags: [],
  semanticType: "event",
  strength: 0.5,
})
const connectedRow = (recordId: string, peer: string): CausalLinks => ({
  recordId,
  namespace: "lab",
  connections: [{ id: peer, weight: 0.25 }],
  connectionTypes: [{ id: peer, kind: "causal" }],
})
const early = item("a", 0)
const late = item("b", 1)
const left = connectedRow("a", "b")
const right = connectedRow("b", "a")
const frame: CausalWindow = { namespace: "lab", records: [early, late], links: [left, right] }

test("mixed scopes and missing causal endpoints fail without changing a scoped topology", () => {
  const graph = new Topology()
  graph.connectBidirectional(nodeIdFor("a"), nodeIdFor("b"), 0.75)
  const scoped = { namespace: "lab", graph }
  expect(extractCausalEdges(frame, scoped).edges[0]?.weight).toBe(0.75)
  expect(() => extractCausalEdges(frame, { ...scoped, namespace: "other" })).toThrow()
  for (const change of [
    { records: [early, { ...late, namespace: "other" }] },
    { records: [early, early] },
    { records: [early] },
    { links: [{ ...left, namespace: "other" }] },
    { links: [left, left] },
    { links: [{ ...right, causedById: "missing" }] },
    { links: [{ ...right, causedById: "b" }] },
    { links: [connectedRow("a", "a")] },
    { links: [connectedRow("unknown", "b")] },
    { links: [{ ...left, connectionTypes: [...left.connectionTypes, ...left.connectionTypes] }] },
    { links: [{ ...left, connections: [...left.connections, ...left.connections] }] },
    { links: [{ ...left, connections: [{ id: "b", weight: 1.1 }] }] },
  ])
    expect(() => extractCausalEdges({ ...frame, ...change }, scoped)).toThrow()
  expect(graph.edgeCount).toBe(2)
  expect(graph.edgeWeight(nodeIdFor("a"), nodeIdFor("b"))).toBe(0.75)
})

test("a tie does not imply direction, and only actual parent declarations can name both ways", () => {
  const records = [early, item("b", 0)]
  for (const links of [[left], [right], [left, right], [right, left]]) {
    const result = extractCausalEdges({ ...frame, records, links })
    expect(result.ambiguousPairs).toBe(1)
    expect(result.edges).toHaveLength(0)
  }
  const links = [
    { ...left, causedById: "b" },
    { ...right, causedById: "a" },
  ]
  const both = extractCausalEdges({ ...frame, links })
  expect(both.edges.map((row) => row.support)).toStrictEqual([
    { causeId: "a", effectId: "b", explicit: true },
    { causeId: "b", effectId: "a", explicit: true },
  ])
  expect(both.temporalCount).toBe(0)
})

test("a declared parent beats a reverse chronological inference and static hint", () => {
  const direct = { ...left, causedById: "b", connections: [{ id: "b", weight: 0 }] }
  const result = extractCausalEdges({ ...frame, links: [right, direct] })
  expect(result.edges).toStrictEqual([
    {
      support: { causeId: "b", effectId: "a", explicit: true },
      weight: 0,
      timeGap: -1,
      eventTime: 0,
    },
  ])
  const scored = scoreCausalPattern({
    namespace: "lab",
    records: frame.records,
    edges: result.edges.map((row) => row.support),
    competingSupport: 0,
    competingOutcomes: 0,
  })
  expect(scored.temporalConsistency).toBe(0)
  expect(scored.assessment.state).toBe("Rejected")
})

test("nearby scanning spends its 16 slots in time and UTF-8 order even when times tie", () => {
  const same = Array.from({ length: 15 }, (_, i) => item("p" + i, 1))
  const records = [early, item("\u{10000}", 1), ...same, item("\ue000", 1)]
  const result = extractCausalEdges({ ...frame, records, links: [] })
  expect(result.edges).toHaveLength(16)
  expect(result.edges.at(-1)?.support.effectId).toBe("\ue000")
  expect(result.pairsSkippedByBudget).toBe(1)
  expect(result.pairsConsidered).toBe(152)
  expect(result.omittedTemporalEdges).toBe(0)
  expect(extractCausalEdges({ ...frame, records: records.toReversed(), links: [] })).toStrictEqual(
    result,
  )
})

test("explicit evidence gets space before the deterministic temporal prefix", () => {
  const records = Array.from({ length: 322 }, (_, i) => item("r" + i, i))
  const links = [connectedRow("r320", "r321"), connectedRow("r0", "r321")]
  const result = extractCausalEdges({ ...frame, records, links })
  expect(result.edges).toHaveLength(5000)
  expect(result.explicitCount).toBe(2)
  expect(result.omittedTemporalEdges).toBe(17)
  expect(
    result.edges.filter((e) => e.support.causeId === "r315").map((e) => e.support.effectId),
  ).toStrictEqual(["r316", "r317", "r318"])
  expect(
    result.edges.filter((e) => e.support.explicit).map((e) => e.support.causeId),
  ).toStrictEqual(["r0", "r320"])
  expect(
    extractCausalEdges({ ...frame, records: records.toReversed(), links: links.toReversed() }),
  ).toStrictEqual(result)
})

test("invalid projections and inherited parents cannot create hidden links", () => {
  const sparse: never[] = []
  sparse.length = 1
  const inherited = Object.assign(Object.create({ causedById: "b" }), left) as unknown
  const getter = Object.defineProperty([left], 0, { get: () => left })
  for (const links of [
    sparse,
    getter,
    [inherited],
    [{ ...left, causedById: undefined }],
    [{ ...left, connections: sparse }],
    [{ ...left, connectionTypes: sparse }],
    [{ ...left, connections: [{ id: "b", weight: NaN }] }],
    [{ ...left, connectionTypes: [{ id: "b", kind: "\udc00" }] }],
    [{ ...left, connections: [{ id: "b", weight: 0.5, extra: true }] }],
  ]) {
    expect(() => Reflect.apply(extractCausalEdges, null, [{ ...frame, links }])).toThrow()
  }
})

test("topology authorization cannot be inherited from the prototype", () => {
  const scoped = { namespace: "lab", graph: new Topology() }
  for (const value of [
    Object.create(scoped) as unknown,
    { namespace: "lab" },
    { graph: scoped.graph },
  ])
    expect(() => Reflect.apply(extractCausalEdges, null, [frame, value])).toThrow()
})

test("the explicit budget retains all 5000 assertions or refuses the whole window", () => {
  const records = [early, ...Array.from({ length: 5000 }, (_, i) => item("e" + i, 1))]
  const links: CausalLinks[] = records.slice(1).map((row) => ({
    recordId: row.id,
    namespace: "lab",
    causedById: "a",
    connections: [],
    connectionTypes: [],
  }))
  const result = extractCausalEdges({ ...frame, records, links })
  expect(result.explicitCount).toBe(5000)
  expect(result.temporalCount).toBe(0)
  expect(result.omittedTemporalEdges).toBe(0)
  expect(result.pairsConsidered <= records.length * 16).toBe(true)
  expect(() =>
    extractCausalEdges({
      ...frame,
      records: [...records, late],
      links: [...links, { ...right, causedById: "a" }],
    }),
  ).toThrow()
})
