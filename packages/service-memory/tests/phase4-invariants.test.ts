import { Effect } from "effect"
import { expect, test } from "vite-plus/test"
import { previewMaintenance, type MaintenanceRecord, type MaintenanceRun } from "../src/index.ts"
import { debt } from "./discovery-input.ts"
import { maintenanceRow, postClock, postWindow, withGraph } from "./post-input.ts"

const size = 1024

function readOnly(value: unknown): boolean {
  if (value === null || typeof value !== "object") return true
  return Object.isFrozen(value) && Object.values(value).every(readOnly)
}

function sample(i: number): MaintenanceRecord {
  const id = String(i).padStart(6, "0")
  const label = "region-" + Math.floor(i / 8)
  const row = withGraph(
    maintenanceRow(id, "Pilot records for area " + label + " checkpoint " + id),
    (g) => ({
      ...g,
      record: { ...g.record, tags: [label, "topic", "topic"] },
    }),
  )
  return {
    ...row,
    evidence: { ...row.evidence, createdAt: 10000 + i },
    status: "done",
    completedAt: postClock,
  }
}

function runCycle(records: readonly MaintenanceRecord[], previous?: MaintenanceRun) {
  const rules = Array.from({ length: size }, (_, i) => ({
    tag: "topic",
    maxAgeDays: 100000 + i,
    keepRecent: 0,
  }))
  const completedRules = rules.map(({ tag, maxAgeDays }) => ({ tag, maxAgeDays }))
  const window = {
    ...postWindow(...records),
    rules,
    completedRules,
    consolidationEnabled: true,
    synthesisEnabled: true,
    archivalEnabled: true,
  }
  return Effect.runPromise(
    previewMaintenance(
      {
        window,
        cycle: previous ? "2" : "1",
        decayEnabled: true,
        reflectEnabled: true,
        insightsEnabled: true,
      },
      debt,
      previous,
    ),
  )
}

test(
  "full maintenance bounds successor and seed work across two read-only cycles",
  { timeout: 60_000 },
  async () => {
    const records = Array.from({ length: size }, (_, i) => sample(i))
    const before = JSON.stringify(records)
    const first = await runCycle(records)
    const snapshot = JSON.stringify(first.report)
    const left = await runCycle(records, first)
    const right = await runCycle(records.toReversed(), first)
    expect(first.report.discovery.concept.discovery.seedsFound).toBe(0)
    expect(right.report).toStrictEqual(left.report)
    expect(readOnly(left.report)).toBe(true)
    expect(JSON.stringify(first.report)).toBe(snapshot)
    expect(JSON.stringify(records)).toBe(before)

    const { post, discovery, removedIds } = left.report
    expect(removedIds).toStrictEqual([])
    expect(post.records).toHaveLength(size)
    expect(post.consolidation.merged).toBe(0)
    expect(post.consolidation.checked).toBe(30_088)
    const { extraction } = discovery.causal
    const checked = 16 * size - (16 * 17) / 2
    expect(extraction.pairsConsidered).toBe(checked)
    expect(extraction.pairsSkippedByBudget).toBe((size * (size - 1)) / 2 - checked)
    expect(extraction.edges).toHaveLength(5000)
    expect(extraction.temporalCount).toBe(5000)
    expect(extraction.omittedTemporalEdges).toBe(checked - 5000)
    expect(discovery.belief.totalBeliefs).toBe(size / 8)
    const concepts = discovery.concept.discovery
    expect(concepts.seedsFound).toBe(size / 8)
    expect(concepts.seedsCapped).toBe(size / 8 - 80)
    expect(concepts.pairwiseComparisons).toBe((80 * 79) / 2)
    expect(concepts.candidates).toHaveLength(1)
    const firstEdge = extraction.edges[0]
    const survivor = post.records[0]
    if (!firstEdge || !survivor) throw new Error("Missing cycle output")
    expect(Reflect.set(firstEdge.support, "causeId", "other")).toBe(false)
    expect(Reflect.set(survivor.evidence.record.row.graph.record, "content", "other")).toBe(false)
    expect(Reflect.set(discovery.policy.hints, "length", 0)).toBe(false)
    expect(Reflect.set(left.report.current.metrics, "totalRecords", 0)).toBe(false)
  },
)
