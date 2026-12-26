import { expect, test } from "vite-plus/test"
import health from "../../../fixtures/golden/phase-4/insight-health.json" with { type: "json" }
import { detectHealthInsights, previewMemoryDecay, type DecayRecord } from "../src/index.ts"
import { readF32 } from "./float-fixture.ts"

type Row = (typeof health.cases | typeof health.observations)[number]["input"][number]

function healthRow(row: Row): DecayRecord {
  const {
    id,
    strengthHex,
    level,
    activationCount,
    tags,
    pinned,
    validUntil,
    supersededAt,
    archiveProtected,
  } = row
  return {
    pinned,
    supersededAt,
    archiveProtected,
    graph: {
      record: {
        id,
        namespace: "one",
        content: id,
        tags,
        pinned,
        ...(validUntil === null ? {} : { validUntil }),
      },
      strength: readF32(strengthHex),
      level,
      activationCount,
      sourceType: "recorded",
      connections: [],
      connectionTypes: [],
    },
  }
}

for (const { name, input, expected } of health.cases) {
  test("Rust record health " + name, () => {
    const rows = input.map(healthRow)
    expect(detectHealthInsights("one", rows)).toStrictEqual(expected)
    expect(detectHealthInsights("one", rows.reverse())).toStrictEqual(expected)
  })
}

for (const {
  name,
  issue,
  input,
  expected,
  protected: protectedIds,
  archived,
} of health.observations) {
  test(issue + " protected record in raw warning " + name, () => {
    const rows = input.map(healthRow)
    const rawRisk = expected.find((h) => h.insightType === "decay_risks")
    if (!rawRisk) throw new Error("Missing raw warning")
    expect(protectedIds).toHaveLength(name === "mixed" ? 6 : 1)
    expect(protectedIds.every((id) => rawRisk.recordIds.includes(id))).toBe(true)
    expect(previewMemoryDecay("one", rows).archivedIds.toSorted()).toStrictEqual(archived)
    const report = detectHealthInsights("one", rows)
    if (name !== "mixed") {
      expect(archived).toStrictEqual([])
      expect(report).toStrictEqual([])
      return
    }
    expect(rawRisk.recordIds).toHaveLength(8)
    expect(archived).toStrictEqual(["ordinary-a", "ordinary-b"])
    expect(report).toStrictEqual([
      {
        phase: "RecordHealth",
        severity: "High",
        insightType: "decay_risks",
        recordIds: ["ordinary-a", "ordinary-b"],
        evidence: [{ key: "count", value: "2" }],
        description: "2 records at risk of archival (strength < 0.15)",
      },
      expected.find((h) => h.insightType === "promotion_candidates"),
    ])
  })
}
