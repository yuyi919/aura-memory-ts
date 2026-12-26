import { expect, test } from "vite-plus/test"
import pressure from "../../../fixtures/golden/phase-4/archival-pressure.json" with { type: "json" }
import { readF32 } from "./float-fixture.ts"
import { previewMaintenanceArchival, type ArchivalRecord } from "../src/index.ts"
import { maintenanceRow, postClock, withGraph } from "./post-input.ts"

function archiveCandidate(id: string, tags: string[], createdAt = 10): ArchivalRecord {
  const item = withGraph(maintenanceRow(id, "In process"), (g) => ({
    ...g,
    record: { ...g.record, tags },
  }))
  return {
    row: item.evidence.record.row,
    createdAt,
    status: "done",
    completedAt: postClock,
    timestamp: null,
    createdAtMetadata: null,
  }
}
const base = { namespace: "ops", at: postClock }

for (const { name, input, expected } of pressure.cases) {
  test("Rust ordered quotas " + name, () => {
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
    const result = previewMaintenanceArchival({ ...input, records: records.toReversed() })
    expect(result.removedIds).toStrictEqual(expected.removedIds)
    expect(result.records).toStrictEqual(
      records.filter((item) => expected.retainedIds.includes(item.row.graph.record.id)),
    )
    expect(result.archived).toBe(expected.archived)
    expect(result.missingCompletionIds).toStrictEqual([])
  })
}

function repeated(n: number) {
  const records = Array.from({ length: n }, (_, i) => archiveCandidate("stress-" + i, ["topic"]))
  const rules = Array.from({ length: n }, (_, i) => ({
    tag: "topic",
    maxAgeDays: 100000 + i,
    keepRecent: 0,
  }))
  const completedRules = rules.map(({ tag, maxAgeDays }) => ({ tag, maxAgeDays }))
  let calls = 0
  const saved: TypedPropertyDescriptor<Set<unknown>["has"]> | undefined =
    Object.getOwnPropertyDescriptor(Set.prototype, "has")
  const has = saved?.value
  if (!has) throw new Error("Missing Set.has")
  let result
  try {
    Set.prototype.has = function (this: Set<unknown>, id: unknown) {
      if (typeof id === "string" && id.startsWith("stress-")) calls++
      return has.call(this, id)
    }
    result = previewMaintenanceArchival({ ...base, records, rules, completedRules })
  } finally {
    Set.prototype.has = has
  }
  return { calls, result }
}

for (const {
  input: { n },
  expected,
} of pressure.observations) {
  test("UP-142 repeated rules with no expired deadline for " + n, () => {
    const { calls, result } = repeated(n)
    expect(expected.recordVisits).toBe(2 * n * n)
    expect(result.archived).toBe(expected.archived)
    expect(result.records).toHaveLength(expected.retained)
    expect(calls <= 12 * n).toBe(true)
  })
}

test("repeated deadlines bound membership checks independently of record × rule pairs", () => {
  const n = 1024
  const { calls, result } = repeated(n)
  expect(result.archived).toBe(0)
  expect(result.records).toHaveLength(n)
  expect(calls <= 12 * n).toBe(true)
})

test("archival counts still-live overlapping tags and protected rows at their real rank", () => {
  const shield = archiveCandidate("old-protected", ["a"], 1)
  const records = [
    {
      ...shield,
      row: {
        ...shield.row,
        pinned: true,
        graph: { ...shield.row.graph, record: { ...shield.row.graph.record, pinned: true } },
      },
    },
    archiveCandidate("keep", ["a", "a"], 2),
    archiveCandidate("shared", ["a", "b"], 3),
    archiveCandidate("new-protected", ["a", "b"], 4),
  ].map((item) =>
    item.createdAt === 4
      ? { ...item, row: { ...item.row, graph: { ...item.row.graph, salience: 1 } } }
      : item,
  )
  const a = { tag: "a", maxAgeDays: 0, keepRecent: 2 }
  const b = { tag: "b", maxAgeDays: 0, keepRecent: 0 }
  const request = { ...base, records, completedRules: [] }
  const before = JSON.stringify(request)
  expect(previewMaintenanceArchival({ ...request, rules: [b, a, a] }).removedIds).toStrictEqual([
    "shared",
  ])
  expect(previewMaintenanceArchival({ ...request, rules: [a, b, a] }).removedIds).toStrictEqual([
    "keep",
    "shared",
  ])
  expect(JSON.stringify(request)).toBe(before)
})

test("all completion cutoffs are validated before selecting the latest instant", () => {
  const row = archiveCandidate("pending", ["a", "b"])
  const completedRules = [
    { tag: "a", maxAgeDays: 31 },
    { tag: "a", maxAgeDays: 1 },
    { tag: "b", maxAgeDays: 30 },
    { tag: "a", maxAgeDays: 2 },
  ]
  const request = {
    ...base,
    completedRules,
    records: [
      { ...row, completedAt: null },
      { ...archiveCandidate("exact", ["a"]), completedAt: "2026-02-27T13:00:00+01:00" },
      { ...archiveCandidate("before", ["a"]), completedAt: "2026-02-27T11:59:59.999999999Z" },
      { ...archiveCandidate("removed", ["a", "expire"]), completedAt: null },
    ],
    rules: [{ tag: "expire", maxAgeDays: 1, keepRecent: 0 }],
  }
  const result = previewMaintenanceArchival(request)
  expect(result.removedIds).toStrictEqual(["before", "removed"])
  expect(result.missingCompletionIds).toStrictEqual(["pending"])
  expect(
    previewMaintenanceArchival({ ...request, completedRules: completedRules.toReversed() }),
  ).toStrictEqual(result)
  const invalid = { tag: "a", maxAgeDays: 0xffffffff }
  expect(() =>
    previewMaintenanceArchival({ ...request, completedRules: [...completedRules, invalid] }),
  ).toThrow(RangeError)
  expect(() =>
    previewMaintenanceArchival({
      ...request,
      rules: [...request.rules, { ...invalid, keepRecent: 10 }],
    }),
  ).toThrow(RangeError)
})
