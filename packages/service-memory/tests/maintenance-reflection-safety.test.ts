import { expect, test } from "vite-plus/test"
import {
  buildMaintenanceReflection,
  inspectBeliefs,
  summarizeMaintenanceHistory,
  type ReflectionInput,
  type MaintenanceMetrics,
  type ScheduledTask,
  type ContradictionCluster,
} from "../src/index.ts"

const at = "2026-02-28T12:00:00Z"
function metric(options: Partial<MaintenanceMetrics> = {}): MaintenanceMetrics {
  return {
    timestamp: at,
    dominantPhase: "policy",
    totalRecords: 1,
    recordsArchived: 0,
    insightsFound: 0,
    volatileRecords: 0,
    beliefChurn: 0,
    stableCauses: 0,
    rejectedCauses: 0,
    stableHints: 0,
    suppressedHints: 0,
    rejectedHints: 0,
    feedbackBeliefsTouched: 0,
    feedbackNetConfidenceDelta: 0,
    feedbackNetVolatilityDelta: 0,
    cumulativeCorrections: 0,
    cycleTimeMs: 0,
    ...options,
  }
}
function scheduled(id: string): ScheduledTask {
  return {
    namespace: "ops",
    id,
    tags: ["t"],
    content: id,
    status: "active",
    description: null,
    completed: null,
    dueDate: "2026-02-27",
    salience: 0.5,
    strength: 1,
  }
}
function group(id: string): ContradictionCluster {
  return {
    id,
    namespace: "ops",
    beliefIds: [id],
    beliefKeys: [id],
    recordIds: [id],
    sharedTags: [id],
    avgVolatility: 0.5,
    avgStability: 1,
    totalConflictMass: 1,
    maxConflictMass: 1,
    unresolvedBeliefCount: 1,
    highVolatilityBeliefCount: 1,
  }
}
function reflection(options: Partial<ReflectionInput> = {}): ReflectionInput {
  return {
    schedule: { at, taskTag: "t", namespace: "ops", tasks: [] },
    metrics: [metric()],
    clusters: [],
    ...options,
  }
}

test("the three reflection jobs share one project and feed a scoped digest", () => {
  const { clusters } = inspectBeliefs({
    namespace: "ops",
    limit: 4,
    beliefs: [
      {
        namespace: "ops",
        beliefId: "bill",
        key: "billing",
        state: "unresolved",
        volatility: 0.5,
        stability: 0,
        conflictMass: 2,
        recordIds: ["r"],
      },
    ],
    records: [{ id: "r", namespace: "ops", tags: ["tax"] }],
  })
  const current = metric({ beliefChurn: 0.25, cycleTimeMs: 2.5 })
  const window = reflection({
    schedule: { ...reflection().schedule, tasks: [scheduled("a")] },
    metrics: [current],
    clusters,
  })
  const before = JSON.stringify(window)
  const { summary } = buildMaintenanceReflection(window)
  expect(summary.findings.map((f) => f.kind)).toStrictEqual([
    "unresolved_contradiction",
    "repeated_blocker",
    "trend_tension",
  ])
  expect(summary.findings[0]?.score).toBe(2)
  expect(summary.findings[0]?.detail).toBe(
    "Avg volatility 0.50, conflict mass 2.00, shared tags: tax.",
  )
  expect(summary.findings[2]?.detail).toBe(
    "Avg belief churn 0.25, policy suppression 0.00, cycle time 2ms.",
  )
  const report = summarizeMaintenanceHistory({
    namespaces: ["ops"],
    cycles: [{ metrics: current, reflection: summary }],
  })
  expect(report.digest.namespaces).toStrictEqual(["ops"])
  expect(report.digest.totalFindings).toBe(3)
  expect(report.digest.highSeverityFindings).toBe(1)
  expect(JSON.stringify(window)).toBe(before)
})

test("each job retains its own quota and equal scores stay in source order", () => {
  const input = reflection({
    schedule: { ...reflection().schedule, tasks: ["z", "b", "a"].map(scheduled) },
    clusters: ["two", "one", "three", "extra"].map(group),
    metrics: [metric({ beliefChurn: 0.5, suppressedHints: 1 })],
  })
  const result = buildMaintenanceReflection(input)
  expect(result.overdueCount).toBe(3)
  expect(result.contradictionCount).toBe(4)
  expect(result.reminders).toHaveLength(3)
  expect(result.summary.report).toStrictEqual({
    jobsRun: 3,
    blockerFindings: 2,
    contradictionFindings: 2,
    trendFindings: 1,
    totalFindings: 5,
    capped: false,
  })
  expect(result.summary.findings.map((f) => f.relatedIds)).toStrictEqual([
    ["a"],
    ["b"],
    ["two"],
    ["one"],
    [],
  ])
  expect(result.summary.digest).toBe(
    "5 reflection finding(s): Overdue task remains active: a; Overdue task remains active: b",
  )
})

test("the pressure calculation keeps its predecessor across the 32-snapshot boundary", () => {
  const metrics = Array.from({ length: 1100 }, (_, i) =>
    metric({
      timestamp: i === 1099 ? at : "earlier",
      cumulativeCorrections: i < 1068 ? 0 : 2,
      volatileRecords: i === 1099 ? 2 : 0,
    }),
  )
  expect(buildMaintenanceReflection(reflection({ metrics })).summary.findings).toHaveLength(0)
  const noPrior = buildMaintenanceReflection(reflection({ metrics: metrics.slice(-32) }))
  expect(noPrior.summary.findings[0]?.severity).toBe("high")
})
test("no stale metric, extra cluster, invalid number or crossed identity enters a reflection", () => {
  const c = group("a")
  for (const bad of [
    reflection({ metrics: [] }),
    reflection({ metrics: [metric({ timestamp: "old" })] }),
    reflection({ metrics: [metric({ timestamp: " " }), metric()] }),
    reflection({ metrics: [metric({ dominantPhase: "" })] }),
    reflection({ metrics: [metric({ feedbackNetConfidenceDelta: 1e40 })] }),
    reflection({ clusters: ["a", "b", "c", "d", "e"].map(group) }),
    reflection({ clusters: [c, c] }),
    reflection({ clusters: [c, { ...group("b"), beliefIds: ["a"] }] }),
    ...[
      { namespace: "outside" },
      { beliefIds: [] },
      { beliefKeys: [] },
      { recordIds: [""] },
      { id: " " },
      { sharedTags: ["\udfff"] },
      { avgVolatility: 2 },
      { totalConflictMass: 1e40 },
      { avgStability: Infinity },
      { maxConflictMass: -1 },
      { unresolvedBeliefCount: 2 },
    ].map((d) => reflection({ clusters: [{ ...c, ...d }] })),
  ])
    expect(() => buildMaintenanceReflection(bad)).toThrow()
})
test("nested accessors cannot rewrite the clock, scope or evidence", () => {
  let reads = 0
  const getter = {
    get() {
      reads++
      return "ops"
    },
    enumerable: true,
  }
  for (const input of [
    reflection({ schedule: Object.defineProperty(reflection().schedule, "at", getter) }),
    reflection({ metrics: [Object.defineProperty(metric(), "dominantPhase", getter)] }),
    reflection({ clusters: [Object.defineProperty(group("x"), "namespace", getter)] }),
    reflection({
      clusters: [{ ...group("x"), sharedTags: Object.defineProperty(["x"], 0, getter) }],
    }),
  ])
    expect(() => buildMaintenanceReflection(input)).toThrow()
  expect(reads).toBe(0)
})
test("blocker text and contradiction evidence cannot change after review", () => {
  const ids = ["key"]
  const row = scheduled("due")
  const r = buildMaintenanceReflection(
    reflection({
      schedule: { ...reflection().schedule, tasks: [row] },
      clusters: [{ ...group("a"), beliefIds: ids }],
    }),
  )
  ids[0] = "modified"
  expect(r.summary.findings[1]?.relatedIds).toStrictEqual(["key"])
})
test("display exact integer milliseconds and f32 totals without scientific notation", () => {
  const amount = Math.fround(1e32)
  const r = buildMaintenanceReflection(
    reflection({
      clusters: [{ ...group("x"), totalConflictMass: amount, maxConflictMass: amount }],
      metrics: [metric({ cycleTimeMs: 1e23, beliefChurn: 0.5 })],
    }),
  )
  expect(r.summary.findings[0]?.detail).toBe(
    "Avg volatility 0.50, conflict mass " + BigInt(amount).toString() + ".00, shared tags: x.",
  )
  expect(r.summary.findings[1]?.detail).toBe(
    "Avg belief churn 0.50, policy suppression 0.00, cycle time 99999999999999991611392ms.",
  )
})

test("all numeric cluster fields must be finite even when the candidate will be skipped", () => {
  for (const key of [
    "avgVolatility",
    "avgStability",
    "totalConflictMass",
    "maxConflictMass",
    "unresolvedBeliefCount",
    "highVolatilityBeliefCount",
  ]) {
    for (const n of [NaN, Infinity, -Infinity]) {
      const row = {
        ...group("x"),
        unresolvedBeliefCount: 0,
        totalConflictMass: 0,
        maxConflictMass: 0,
        [key]: n,
      }
      expect(() => buildMaintenanceReflection(reflection({ clusters: [row] }))).toThrow()
    }
  }
})

test("separately inspected batches cannot occupy two slots with one connected component", () => {
  for (const overlap of ["record", "tag", "neither"]) {
    const docs = ["a", "b"].map((id) => ({
      id: overlap === "record" ? "r" : id,
      namespace: "ops",
      tags: overlap === "record" ? [] : [overlap === "tag" ? "shared" : id],
    }))
    function from(ids: readonly number[]) {
      const records = new Map<string, { id: string; namespace: string; tags: string[] }>()
      const beliefs = ids.map((i) => {
        const doc = docs[i]
        if (!doc) throw new Error("Missing document")
        records.set(doc.id, doc)
        return {
          namespace: "ops",
          beliefId: String(i),
          key: String(i),
          state: "unresolved" as const,
          volatility: 0.5,
          stability: 0,
          conflictMass: 0,
          recordIds: [doc.id],
        }
      })
      return inspectBeliefs({ namespace: "ops", limit: 4, records: [...records.values()], beliefs })
        .clusters
    }
    const joined = buildMaintenanceReflection(reflection({ clusters: from([0, 1]) }))
    expect(joined.contradictionCount).toBe(overlap === "neither" ? 2 : 1)
    const split = reflection({ clusters: [...from([0]), ...from([1])] })
    if (overlap === "neither") expect(buildMaintenanceReflection(split)).toStrictEqual(joined)
    else expect(() => buildMaintenanceReflection(split)).toThrow()
  }
})

test("a blocker title survives the digest as text while its ID stays strict", () => {
  const current = metric()
  const task = { ...scheduled("ok"), content: "test\u0000tail" }
  const schedule = { ...reflection().schedule, tasks: [task] }
  const { summary } = buildMaintenanceReflection(reflection({ schedule, metrics: [current] }))
  const history = (title: string, id: string) =>
    summarizeMaintenanceHistory({
      namespaces: ["ops"],
      cycles: [
        {
          metrics: current,
          reflection: {
            ...summary,
            findings: summary.findings.map((f) => ({ ...f, title, relatedIds: [id] })),
          },
        },
      ],
    })
  const result = summarizeMaintenanceHistory({
    namespaces: ["ops"],
    cycles: [{ metrics: current, reflection: summary }],
  })
  expect(result.recent[0]?.findings[0]?.title).toBe("Overdue task remains active: test\u0000tail")
  expect(() => history("valid", "bad\u0000id")).toThrow()
  expect(() => history(" ", "ok")).toThrow()
})

test("only ordered inspection results with evidence for eligible findings are accepted", () => {
  const a = group("a")
  const b = group("b")
  const empty = {
    ...a,
    recordIds: [],
    sharedTags: [],
    totalConflictMass: 0,
    maxConflictMass: 0,
    unresolvedBeliefCount: 0,
    highVolatilityBeliefCount: 0,
    avgVolatility: 0,
    avgStability: 0,
  }
  expect(buildMaintenanceReflection(reflection({ clusters: [empty] })).contradictionCount).toBe(0)
  for (const clusters of [
    [{ ...empty, unresolvedBeliefCount: 1 }],
    [{ ...empty, totalConflictMass: 1, maxConflictMass: 1 }],
    [a, { ...b, avgVolatility: 0.75 }],
    [a, { ...b, totalConflictMass: 2 }],
    [a, { ...b, beliefIds: ["b", "c"], beliefKeys: ["b", "c"] }],
  ])
    expect(() => buildMaintenanceReflection(reflection({ clusters }))).toThrow()
})
