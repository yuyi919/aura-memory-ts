import { expect, test } from "vite-plus/test"
import {
  previewMaintenanceLifecycle,
  type LifecyclePreview,
  type EpistemicRecord,
} from "../src/index.ts"
import raw from "../../../fixtures/golden/phase-4/maintenance-lifecycle.json" with { type: "json" }
import { readF32, f32Hex } from "./float-fixture.ts"

type Source = (typeof raw.cases)[number]["input"] | (typeof raw.observations)[number]["input"]
function request({ steps, records, ...fields }: Source) {
  return {
    steps,
    fields,
    rows: records.map((r): EpistemicRecord => {
      const { row, confidence, volatility } = r
      const { graph } = row
      return {
        ...r,
        confidence: readF32(confidence),
        volatility: readF32(volatility),
        row: {
          ...row,
          graph: {
            ...graph,
            strength: readF32(graph.strength),
            connections: graph.connections.map((e) => ({ ...e, weight: readF32(e.weight) })),
          },
        },
      }
    }),
  }
}
function asBits(result: LifecyclePreview) {
  const { blockedNonIdentity, ...reflect } = result.reflect
  expect(blockedNonIdentity).toBe(0)
  return {
    ...result,
    reflect,
    records: result.records.map((r) => {
      const { row, confidence, volatility } = r
      const { graph } = row
      return {
        ...r,
        confidence: f32Hex(confidence),
        volatility: f32Hex(volatility),
        row: {
          ...row,
          graph: {
            ...graph,
            strength: f32Hex(graph.strength),
            connections: graph.connections.map((e) => ({ ...e, weight: f32Hex(e.weight) })),
          },
        },
      }
    }),
  }
}

for (const { name, input, expected } of raw.cases) {
  test("Rust initial maintenance " + name, () => {
    const { fields, steps, rows } = request(input)
    let records: readonly EpistemicRecord[] = rows
    expect(expected).toHaveLength(steps.length)
    for (const [i, settings] of steps.entries()) {
      const result = previewMaintenanceLifecycle({
        ...fields,
        ...settings,
        records: records.toReversed(),
      })
      expect(asBits(result)).toStrictEqual(expected[i])
      records = result.records
    }
  })
}

for (const { name, issue, input, expected } of raw.observations) {
  test(issue + " preserve original lifecycle " + name, () => {
    const { fields, steps, rows } = request(input)
    const original = expected[0],
      settings = steps[0]
    if (!original || !settings) throw new Error("Missing lifecycle step")
    const run = () => previewMaintenanceLifecycle({ ...fields, ...settings, records: rows })
    if ("panic" in original) {
      expect(issue).toBe("UP-090")
      expect(original.panic).toBe("attempt to calculate the remainder with a divisor of zero")
      expect(run).toThrow()
      return
    }
    const result = run()
    const graph = result.records[0]?.row.graph
    if (issue === "UP-088") {
      if (name === "identity-tag-decay")
        expect(original.records[0]?.row.graph.strength).toBe("3d449ba6")
      else expect(original.removedIds).toStrictEqual(rows.map((r) => r.row.graph.record.id))
      expect(result.removedIds).toStrictEqual([])
      expect(graph?.strength).toBe(rows[0]?.row.graph.strength)
      return
    }
    if (issue === "UP-089") {
      expect(original.records[0]?.row.graph.level).toBe(4)
      expect(original.reflect.promoted).toBe(1)
      expect(result.levelFix).toStrictEqual(original.levelFix)
      expect(result.reflect.blockedNonIdentity).toBe(1)
      expect(result.reflect.promoted).toBe(0)
      expect(graph?.level).toBe(3)
      return
    }
    expect(issue).toBe("UP-091")
    expect(original.removedIds).toStrictEqual(["dead"])
    expect(original.records[0]?.row.graph.connectionTypes.map((t) => t.id)).toStrictEqual(["dead"])
    expect(graph?.connections).toStrictEqual([])
    expect(graph?.connectionTypes).toStrictEqual([])
    expect(graph?.causedById).toBe("dead")
  })
}
