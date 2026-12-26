import { expect, test } from "vite-plus/test"
import examples from "../../../fixtures/golden/phase-4/insight-relationships.json" with { type: "json" }
import issues from "../../../fixtures/golden/phase-4/insight-relationship-issues.json" with { type: "json" }
import { detectRelationshipInsights } from "../src/index.ts"
import { insightInput } from "./insight-input.ts"

for (const { name, input, expected } of examples.cases) {
  test("Rust relationship detectors " + name, () => {
    const snapshot = insightInput(input)
    expect(detectRelationshipInsights(snapshot)).toStrictEqual(expected)
    const records = snapshot.records.toReversed().map((item) => {
      const { row } = item,
        { graph } = row
      return {
        ...item,
        row: {
          ...row,
          graph: {
            ...graph,
            connections: graph.connections.toReversed(),
            connectionTypes: graph.connectionTypes.toReversed(),
          },
        },
      }
    })
    expect(detectRelationshipInsights({ ...snapshot, records })).toStrictEqual(expected)
  })
}

for (const { issue, name, input, expected } of issues.cases) {
  test(issue + " stable and scoped relationship " + name, () => {
    const snapshot = insightInput(input)
    if (name === "foreign") {
      expect(expected[0]?.recordIds).toStrictEqual(["a", "b", "remote"])
      expect(() => detectRelationshipInsights(snapshot)).toThrow()
      return
    }
    const report = detectRelationshipInsights(snapshot)
    if (name === "duplicate-conflict") {
      expect(expected.map((e) => e.recordIds)).toStrictEqual([
        ["first", "first", "identity"],
        ["first", "first", "identity"],
      ])
      expect(report.map((e) => [e.insightType, e.recordIds])).toStrictEqual([
        ["conflict", ["first", "identity"]],
      ])
      return
    }
    if (issue === "UP-070") {
      expect(expected).toHaveLength(0)
      expect(report).toHaveLength(1)
      expect(report[0]?.recordIds).toStrictEqual(["a", "b"])
      expect(report[0]?.evidence).toStrictEqual([
        { key: "connection_weight", value: name === "reverse-only" ? "0.62" : "0.75" },
      ])
      return
    }
    expect(expected).toHaveLength(1)
    expect(report).toStrictEqual([])
    if (name === "one-member") expect(expected[0]?.recordIds).toStrictEqual(["a", "a", "a"])
    if (name === "dangling") expect(expected[0]?.recordIds).toStrictEqual(["a", "secret"])
    if (name === "missing-hub") expect(expected[0]?.insightType).toBe("graph_hubs")
    if (issue === "UP-069") expect(expected[0]?.insightType).toBe("coactivation_momentum")
    if (name === "auto-association")
      expect(
        input.records.every(
          (r) => r.activationCount === 0 && r.connectionTypes[0]?.kind === "associative",
        ),
      ).toBe(true)
  })
}
for (const { issue, input, alternatives } of issues.branches) {
  test(issue + " root uses the UTF-8 minimum child from the original paths", () => {
    expect(alternatives.map((view) => view[0]?.recordIds)).toStrictEqual([
      ["root", "\ue000"],
      ["root", "𐀀"],
    ])
    const snapshot = insightInput(input)
    expect(detectRelationshipInsights(snapshot)).toStrictEqual(alternatives[0])
    expect(
      detectRelationshipInsights({ ...snapshot, records: snapshot.records.toReversed() }),
    ).toStrictEqual(alternatives[0])
  })
}
