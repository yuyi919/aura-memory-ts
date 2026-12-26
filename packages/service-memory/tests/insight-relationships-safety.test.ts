import { expect, test } from "vite-plus/test"
import { detectRelationshipInsights, type InsightWindow } from "../src/index.ts"
import { clock, insightNode, windowOf } from "./insight-input.ts"

test("one record with many duplicate tags cannot create a cluster or extra conflict votes", () => {
  const a = insightNode("a", { tags: ["x", "x", "x", " "] })
  const b = insightNode("b", { level: 4, tags: ["x", "x", " "] })
  const c = insightNode("c", { level: 3, tags: [" "] })
  const report = detectRelationshipInsights(windowOf(c, b, a))
  expect(report.map((x) => [x.insightType, x.recordIds])).toStrictEqual([["conflict", ["a", "b"]]])
  expect(detectRelationshipInsights(windowOf(a))).toStrictEqual([])
})

test("hot and stale use the exact same clock with their respective strength gates", () => {
  const window = windowOf(
    insightNode("old", { lastActivated: clock - 14 * 86400, strength: 0.05 }),
    insightNode("weak-old", { lastActivated: clock - 14 * 86400, strength: 0.049 }),
    insightNode("day", { lastActivated: clock - 86400, activationCount: 3 }),
    insightNode("recent", { lastActivated: clock - 86399, activationCount: 3, strength: 0 }),
    insightNode("rare", { activationCount: 2 }),
  )
  expect(detectRelationshipInsights(window).map((x) => [x.insightType, x.recordIds])).toStrictEqual(
    [
      ["stale_topics", ["old"]],
      ["hot_topics", ["recent"]],
    ],
  )
})

test("outgoing hub degree requires ten distinct authorized neighbours", () => {
  const peers = Array.from({ length: 10 }, (_, i) => insightNode("other" + i))
  const hub = insightNode("main", {
    edges: [
      ["main", 1, "coactivation"],
      ["not-in-view", 1, "coactivation"],
      ...peers.map((_, i): [string, number] => ["other" + i, 0.01]),
    ],
  })
  expect(detectRelationshipInsights(windowOf(hub, ...peers.slice(1)))).toStrictEqual([])
  expect(
    detectRelationshipInsights(windowOf(hub, ...peers)).map((x) => [x.insightType, x.recordIds]),
  ).toStrictEqual([["graph_hubs", ["main"]]])
})

test("co-activation uses the strongest explicitly typed observation once per exact pair", () => {
  const a = insightNode("a", {
    edges: [
      ["b:c", 0.625, "coactivation"],
      ["c", 1, "associative"],
    ],
  })
  const b = insightNode("b:c", { edges: [["a", 1, "causal"]] })
  const c = insightNode("a:b", { edges: [["c", 0.6, "coactivation"]] })
  const d = insightNode("c", {
    edges: [
      ["a:b", 0.875, "coactivation"],
      ["a", 0.49, "coactivation"],
    ],
  })
  const window = windowOf(d, c, b, a)
  const before = JSON.stringify(window)
  const current = detectRelationshipInsights(window)
  expect(current.map((x) => [x.recordIds, x.evidence])).toStrictEqual([
    [["a", "b:c"], [{ key: "connection_weight", value: "0.62" }]],
    [["a:b", "c"], [{ key: "connection_weight", value: "0.88" }]],
  ])
  expect(detectRelationshipInsights(windowOf(a, b, c, d))).toStrictEqual(current)
  expect(JSON.stringify(window)).toBe(before)
})

test("chains follow one UTF-8 successor at most ten hops including in a deep window", () => {
  const ids = Array.from({ length: 1200 }, (_, i) => String(3000 - i))
  const rows = ids.map((id, i) =>
    i === 0 ? insightNode(id) : insightNode(id, { parent: String(3001 - i) }),
  )
  const paths = detectRelationshipInsights(
    windowOf(
      ...rows.reverse(),
      insightNode("loop", { parent: "loop" }),
      insightNode("orphan", { parent: "hidden" }),
    ),
  )
  expect(paths.map((p) => p.recordIds)).toStrictEqual([ids.slice(0, 11)])
})

test("a relationship window cannot introduce a second clock or bypass scope with accessors", () => {
  const item = insightNode("one")
  const invalid = (input: InsightWindow) =>
    expect(() => detectRelationshipInsights(input)).toThrow()
  const good = windowOf(item)
  expect(detectRelationshipInsights(good)).toStrictEqual([])
  invalid({ ...good, namespace: "other" })
  invalid(windowOf(item, item))
  for (const at of [-1, NaN, Infinity, clock - 1]) invalid({ ...good, at })
  for (const lastActivated of [NaN, Infinity, -1]) invalid(windowOf({ ...item, lastActivated }))
  for (const activationVelocity of [-1, Infinity, NaN, 2 ** 128])
    invalid(windowOf({ ...item, activationVelocity }))
  invalid(windowOf(insightNode("bad\0id")))
  invalid(windowOf(insightNode("bad", { semanticType: "\ud800" })))
  let calls = 0
  invalid({
    ...good,
    get at() {
      calls++
      return clock
    },
  })
  invalid(
    windowOf({
      ...item,
      get lastActivated() {
        calls++
        return clock
      },
    }),
  )
  const link = {
    id: "x",
    get weight() {
      calls++
      return 1
    },
  }
  invalid(
    windowOf({ ...item, row: { ...item.row, graph: { ...item.row.graph, connections: [link] } } }),
  )
  expect(calls).toBe(0)
  const injected = { ...good, estimated: true }
  invalid(injected)
})

test("round the incoming weight to f32 before checking co-activation", () => {
  const pair = (weight: number) =>
    detectRelationshipInsights(
      windowOf(insightNode("a", { edges: [["b", weight, "coactivation"]] }), insightNode("b")),
    )
  const midpoint = 0.5 - 2 ** -26
  expect(pair(midpoint)[0]?.evidence).toStrictEqual([{ key: "connection_weight", value: "0.50" }])
  expect(pair(midpoint - 2 ** -54)).toStrictEqual([])
})
