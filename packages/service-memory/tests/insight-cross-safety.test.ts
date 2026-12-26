import { expect, test } from "vite-plus/test"
import {
  detectInsights,
  detectCrossDomainInsights,
  detectHealthInsights,
  detectRelationshipInsights,
  type InsightWindow,
  type Insight,
} from "../src/index.ts"
import { clock, insightInput, insightNode, windowOf } from "./insight-input.ts"
import { knowledgeGaps } from "../src/insight-pairs.ts"
import overflow from "../../../fixtures/golden/phase-4/insight-gap-overflow.json" with { type: "json" }
import raw from "../../../fixtures/golden/phase-4/insight-cross-issues.json" with { type: "json" }

for (const { name, input, issue, expected } of raw.cases) {
  test(issue + " stable cross-domain evidence " + name, () => {
    const snapshot = insightInput(input)
    const report = detectCrossDomainInsights(snapshot)
    expect(
      detectCrossDomainInsights({ ...snapshot, records: snapshot.records.toReversed() }),
    ).toStrictEqual(report)
    const { insights } = report
    if (name === "asymmetric") {
      expect(expected).toHaveLength(2)
      expect(insights).toStrictEqual(expected.find((view) => view[0]?.recordIds[0] === "b"))
      return
    }
    if (issue === "UP-074") {
      expect(expected).toHaveLength(2)
      if (name.startsWith("two-")) {
        expect(insights).toStrictEqual([])
        expect(expected.some((view) => view.length === 1)).toBe(true)
        return
      }
      const weights = expected
        .map((v) => v[0]?.evidence.find((e) => e.key === "avg_bridge_weight")?.value)
        .sort((a, b) => Number(a) - Number(b))
      expect(weights).toStrictEqual(
        name === "bridge-direction" ? ["0.00", "0.62"] : ["0.62", "0.88"],
      )
      expect(insights).toHaveLength(1)
      const fields = Object.fromEntries((insights[0]?.evidence ?? []).map((e) => [e.key, e.value]))
      expect(fields).toStrictEqual({
        cluster_a_tag: "a",
        cluster_b_tag: "b",
        cluster_a_size: "3",
        cluster_b_size: "3",
        bridge_count: "1",
        avg_bridge_weight: name === "bridge-direction" ? "0.62" : "0.88",
      })
      return
    }
    if (issue === "UP-075") {
      expect(expected).toHaveLength(2)
      expect(insights[0]?.recordIds).toStrictEqual(["\ue000", "𐀀"])
      expect(insights[0]?.evidence.find((e) => e.key === "top_velocity")?.value).toBe("2.2")
      return
    }
    if (issue === "UP-067") {
      expect(expected.some((v) => v[0]?.description.includes("x, x"))).toBe(true)
      expect(insights[0]?.description).toBe("Potentially conflicting decisions on [x]: 'a' vs 'b'")
      return
    }
    expect(expected.some((view) => view[0]?.insightType === "serendipity")).toBe(true)
    if (name === "causal-reverse") expect(expected.some((view) => view.length === 0)).toBe(true)
    expect(insights).toStrictEqual([])
  })
}

test("the combined report uses a single authorized snapshot and never changes phase order", () => {
  const snapshot = windowOf(
    insightNode("a", { strength: 0.06, tags: ["red"] }),
    insightNode("b", {
      tags: ["red"],
      semanticType: "preference",
      activationCount: 4,
      activationVelocity: 3,
    }),
    insightNode("c", { tags: ["red"], semanticType: "preference", level: 4 }),
  )
  const before = JSON.stringify(snapshot)
  const cross = detectCrossDomainInsights(snapshot)
  const report = detectInsights(snapshot)
  expect(report).toStrictEqual({
    ...cross,
    insights: [
      ...detectHealthInsights(
        "one",
        snapshot.records.map((v) => v.row),
      ),
      ...detectRelationshipInsights(snapshot),
      ...cross.insights,
    ],
  })
  expect(report.insights.map((h) => h.insightType)).toStrictEqual([
    "decay_risks",
    "cluster",
    "conflict",
    "hot_topics",
    "trending",
    "preference_pattern",
  ])
  expect(JSON.stringify(snapshot)).toBe(before)
  for (const bad of [
    { ...snapshot, namespace: "foreign" },
    { ...snapshot, at: clock - 1 },
    { ...snapshot, records: [...snapshot.records, ...snapshot.records] },
  ]) {
    expect(() => detectInsights(bad)).toThrow()
    expect(() => detectCrossDomainInsights(bad)).toThrow()
  }
})

test("knowledge gaps count a reciprocal pair once and two opposed one-way links twice", () => {
  const pair = (two: boolean) =>
    windowOf(
      insightNode("x1", { tags: ["x"], edges: [["y1", 0.25]] }),
      insightNode("x2", { tags: ["x"] }),
      insightNode("x3", { tags: ["x"] }),
      insightNode("y1", { tags: ["y"], edges: [[two ? "x2" : "x1", 0.75]] }),
      insightNode("y2", { tags: ["y"] }),
      insightNode("y3", { tags: ["y"] }),
    )
  const report = detectCrossDomainInsights(pair(false))
  expect(report.knowledgeGaps).toStrictEqual({ checked: 1, complete: true })
  expect(report.insights[0]?.evidence[0]).toStrictEqual({ key: "avg_bridge_weight", value: "0.75" })
  expect(detectCrossDomainInsights(pair(true)).insights).toHaveLength(0)
})
test("a stronger edge cannot borrow the other endpoint's label or hide an explicit cause", () => {
  const snapshot = (parent?: string) =>
    windowOf(
      insightNode("a", { strength: 1, tags: ["x"], edges: [["b", 1, "custom"]] }),
      insightNode("b", {
        strength: 1,
        tags: ["y"],
        edges: [["a", 0.625, "reflective"]],
        ...(parent ? { parent } : {}),
      }),
    )
  const { insights } = detectCrossDomainInsights(snapshot())
  expect(insights[0]?.recordIds).toStrictEqual(["b", "a"])
  expect(insights[0]?.evidence.find((e) => e.key === "connection_weight")?.value).toBe("0.62")
  expect(detectCrossDomainInsights(snapshot("a")).insights).toHaveLength(0)
})

test("unrelated decisions do not consume the pairing quota", () => {
  const rows = Array.from({ length: 1100 }, (_, i) =>
    insightNode(String(i), { semanticType: "decision", tags: [String(i)] }),
  )
  const report = detectCrossDomainInsights(windowOf(...rows))
  expect(report.decisions).toStrictEqual({ checked: 0, complete: true })
  expect(report.insights).toHaveLength(0)
})

test("all three pairing limits are independent and stable for 1100 dense candidates", () => {
  const rows = Array.from({ length: 1100 }, (_, i) =>
    insightNode(String(i).padStart(4, "0"), {
      semanticType: "decision",
      strength: 1,
      tags: ["shared", "tag" + Math.floor(i / 3)],
      edges: Array.from({ length: 5 }, (_, j) => [
        String((i + 1 + j) % 1100).padStart(4, "0"),
        0.75,
        "associative",
      ]),
    }),
  )
  const snapshot: InsightWindow = { namespace: "one", at: clock, records: rows }
  const report = detectCrossDomainInsights(snapshot)
  const cut = { checked: 5000, complete: false }
  expect(report.decisions).toStrictEqual(cut)
  expect(report.serendipity).toStrictEqual(cut)
  expect(report.knowledgeGaps).toStrictEqual(cut)
  expect(report.insights.filter((x) => x.insightType === "decision_conflict")).toHaveLength(5000)
  const reverse = detectCrossDomainInsights({ ...snapshot, records: rows.reverse() })
  expect(JSON.stringify(report) === JSON.stringify(reverse)).toBe(true)
})

test("the final eligible pair uses all 5000 slots without falsely reporting a cutoff", () => {
  const run = (n: number) => {
    const a = insightNode("root", {
      strength: 1,
      tags: ["same"],
      edges: Array.from({ length: n }, (_, i) => ["x" + i, 0.75, "reflective"]),
    })
    const peers = Array.from({ length: n }, (_, i) =>
      insightNode("x" + i, { strength: 1, tags: ["same"] }),
    )
    return detectCrossDomainInsights(windowOf(a, ...peers)).serendipity
  }
  expect(run(5000)).toStrictEqual({ checked: 5000, complete: true })
})

for (const { name, input, expected } of overflow.cases) {
  test("UP-076 evaluate disconnected clusters without u32 wrap " + name, () => {
    const neighbours = new Map<string, number>()
    const members = new Map<string, { tags: string[]; neighbours: Map<string, number> }>()
    for (const tag of input.tags) {
      const tags = [tag]
      for (let i = 0; i < input.membersPerCluster; i++) members.set(tag + i, { tags, neighbours })
    }
    expect(expected.reportedGaps).toBe(input.membersPerCluster === 65536 ? 0 : 1)
    const insights: Insight[] = []
    expect(knowledgeGaps(members, insights)).toStrictEqual({ checked: 1, complete: true })
    expect(insights).toHaveLength(1)
    expect(insights[0]?.evidence.find((e) => e.key === "bridge_count")?.value).toBe(
      String(input.bridges),
    )
  })
}
