import { expect, test } from "vite-plus/test"
import { previewMaintenanceArchival, type ArchivalRecord } from "../src/index.ts"
import raw from "../../../fixtures/golden/phase-4/maintenance-archival.json" with { type: "json" }
import { readF32 } from "./float-fixture.ts"
type Source = (typeof raw.cases)[number]["input"] | (typeof raw.observations)[number]["input"]

function archivalInput(input: Source) {
  const records = input.records.map((item): ArchivalRecord => {
    const { row } = item
    const { graph } = row
    return {
      ...item,
      row: {
        ...row,
        graph: { ...graph, strength: readF32(graph.strength), salience: readF32(graph.salience) },
      },
    }
  })
  return { ...input, records }
}

for (const { name, input, expected } of raw.cases) {
  test("Rust archival " + name, () => {
    const { records, ...config } = archivalInput(input)
    const result = previewMaintenanceArchival({ ...config, records: records.toReversed() })
    expect(result.archived).toBe(expected.archived)
    expect(result.removedIds).toStrictEqual(expected.removedIds)
    expect(result.missingCompletionIds).toStrictEqual([])
    expect(result.records.map((item) => item.row.graph.record.id)).toStrictEqual(
      expected.retainedIds,
    )
    const survivors = new Set<string>(expected.retainedIds)
    expect(result.records).toStrictEqual(
      records.filter((item) => survivors.has(item.row.graph.record.id)),
    )
  })
}

for (const { name, issue, input, expected } of raw.observations) {
  test(issue + " original archive observation " + name, () => {
    const request = archivalInput(input)
    if ("panic" in expected) {
      expect(issue).toBe("UP-093")
      expect(expected.panic).toBe("`DateTime - TimeDelta` overflowed")
      expect(() => previewMaintenanceArchival(request)).toThrow(RangeError)
      return
    }
    const ids = request.records.map((item) => item.row.graph.record.id)
    expect(ids).toHaveLength(1)
    expect(expected).toStrictEqual({ archived: 1, retainedIds: [], removedIds: ids })
    expect(previewMaintenanceArchival(request)).toStrictEqual({
      archived: 0,
      removedIds: [],
      records: request.records,
      missingCompletionIds: issue === "UP-092" ? ids : [],
    })
  })
}
