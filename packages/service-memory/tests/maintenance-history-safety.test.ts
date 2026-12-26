import { expect, test } from "vite-plus/test"
import {
  summarizeMaintenanceHistory,
  type MaintenanceCycle,
  type MaintenanceMetrics,
  type ReflectionFinding,
} from "../src/index.ts"

function finding(overrides: Partial<ReflectionFinding> = {}): ReflectionFinding {
  return {
    kind: "blocker",
    namespace: "one",
    title: "task",
    detail: "review",
    severity: "medium",
    score: 0.25,
    relatedIds: ["a"],
    ...overrides,
  }
}
function cycle(
  i: number,
  metrics: Partial<MaintenanceMetrics> = {},
  findings: readonly ReflectionFinding[] = [],
): MaintenanceCycle {
  const input = {
    timestamp: "t" + i,
    dominantPhase: "policy",
    totalRecords: i,
    recordsArchived: 0,
    insightsFound: 1,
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
    cumulativeCorrections: i,
    cycleTimeMs: 0,
    ...metrics,
  }
  return {
    metrics: input,
    reflection: {
      timestamp: input.timestamp,
      dominantPhase: input.dominantPhase,
      digest: "report " + i,
      report: {
        jobsRun: 3,
        blockerFindings: findings.length,
        contradictionFindings: 0,
        trendFindings: 0,
        totalFindings: findings.length,
        capped: false,
      },
      findings,
    },
  }
}
function history(cycles: readonly MaintenanceCycle[], limit?: number) {
  return summarizeMaintenanceHistory({
    namespaces: ["one"],
    cycles,
    ...(limit === undefined ? {} : { limit }),
  })
}
test("a history measures deltas only since the first observation and saturates after a reset", () => {
  const r = history([18, 21, 0, 1].map((n, i) => cycle(i, { cumulativeCorrections: n })))
  expect(r.trends.recent.map((s) => s.correctionEvents)).toStrictEqual([0, 3, 0, 1])
  expect(r.trends.avgCorrectionEvents).toBe(1)
  expect(r.digest.latestTimestamp).toBe("t3")
})
test("a full window keeps its predecessor for the first delta and distinct read limits", () => {
  const many = Array.from({ length: 1100 }, (_, i) =>
    cycle(i, {}, [finding({ title: "report " + i, score: i })]),
  )
  const all = history(many, 100)
  expect(all.trends.recent).toHaveLength(32)
  expect(all.trends.recent[0]?.timestamp).toBe("t1068")
  expect(all.trends.totalCorrectionsInWindow).toBe(32)
  expect(all.recent).toHaveLength(16)
  expect(all.recent[0]?.timestamp).toBe("t1099")
  expect(all.recent[15]?.timestamp).toBe("t1084")
  expect(all.digest.summaryCount).toBe(16)
  expect(all.digest.topFindings.map((x) => x.score)).toStrictEqual([
    1099, 1098, 1097, 1096, 1095, 1094,
  ])
  expect(history(many).digest.summaryCount).toBe(8)
  expect(history(many, 0).digest.summaryCount).toBe(1)
})
test("equal kind statistics are ordered before the top twelve cutoff", () => {
  const names = ["𐀀", "\ue000", ...Array.from({ length: 11 }, (_, i) => "a" + i)]
  const items = names.map((kind, i) => cycle(i, {}, [finding({ kind })]))
  const r = history(items, 16)
  expect(r.digest.kinds).toHaveLength(12)
  expect(r.digest.kinds.at(-1)?.kind).toBe("\ue000")
  expect(history(items.toReversed(), 16).digest.kinds).toStrictEqual(r.digest.kinds)
})
test("stable title ties use chronological input, never a timestamp string comparison", () => {
  const a = cycle(9, {}, [finding({ relatedIds: ["old"] })])
  const b = cycle(10, {}, [finding({ relatedIds: ["new"] })])
  const r = history([a, b])
  expect(r.digest.topFindings.map((x) => x.relatedIds[0])).toStrictEqual(["old", "new"])
  expect(r.recent.map((s) => s.timestamp)).toStrictEqual(["t10", "t9"])
  expect(r.digest.latestTimestamp).toBe("t10")
})
test("history cannot expose another scope or silently discard unauthorized older summaries", () => {
  const entry = cycle(0, {}, [finding({ namespace: "foreign" })])
  expect(() => history([entry, ...Array.from({ length: 35 }, (_, i) => cycle(i))], 1)).toThrow()
  expect(() => summarizeMaintenanceHistory({ namespaces: [], cycles: [] })).toThrow()
  expect(() => summarizeMaintenanceHistory({ namespaces: ["one", "one"], cycles: [] })).toThrow()
  expect(() => summarizeMaintenanceHistory({ namespaces: [" "], cycles: [] })).toThrow()
  const permitted = summarizeMaintenanceHistory({
    namespaces: ["foreign", "one"],
    cycles: [entry, cycle(1, {}, [finding()])],
  })
  expect(permitted.digest.namespaces).toStrictEqual(["foreign", "one"])
})
test("no getter can substitute a scope, a finding, or an earlier metric", () => {
  let touched = 0
  const item = cycle(0, {}, [finding()])
  const getter = {
    get() {
      touched++
      return "one"
    },
    enumerable: true,
  }
  const badFinding = Object.defineProperty(finding(), "namespace", getter)
  const related = Object.defineProperty(["a"], 0, getter)
  const old = Object.defineProperty(cycle(2), "metrics", getter)
  expect(() => history([item, old])).toThrow()
  expect(() => history([cycle(0, {}, [badFinding])])).toThrow()
  expect(() => history([cycle(0, {}, [finding({ relatedIds: related })])])).toThrow()
  expect(() => history(Object.defineProperty([item], 0, getter))).toThrow()
  expect(touched).toBe(0)
})
test("reject unpaired data, contradictory counts, invalid text and invalid limits", () => {
  const item = cycle(1, {}, [finding()])
  for (const reflection of [
    { ...item.reflection, timestamp: "earlier" },
    { ...item.reflection, dominantPhase: "decay" },
    { ...item.reflection, report: { ...item.reflection.report, blockerFindings: 0 } },
    { ...item.reflection, report: { ...item.reflection.report, totalFindings: 0 } },
    { ...item.reflection, report: { ...item.reflection.report, capped: true } },
    { ...item.reflection, digest: "\udfff" },
    { ...item.reflection, findings: [finding({ title: "\ud800" })] },
    { ...item.reflection, findings: [finding({ kind: " " })] },
    { ...item.reflection, findings: [finding({ relatedIds: [""] })] },
  ])
    expect(() => history([{ ...item, reflection }])).toThrow()
  expect(() =>
    history([
      cycle(
        1,
        {},
        Array.from({ length: 7 }, () => finding()),
      ),
    ]),
  ).toThrow()
  for (const limit of [-1, 0.3, Infinity, 2 ** 53]) expect(() => history([], limit)).toThrow()
})
test("counts and numeric folds fail closed when representation is lost", () => {
  const max = Number.MAX_SAFE_INTEGER
  for (const metrics of [
    { stableCauses: max, rejectedCauses: 1 },
    { stableHints: max, suppressedHints: 1 },
    { cycleTimeMs: NaN },
    { totalRecords: -1 },
    { feedbackNetConfidenceDelta: 1e50 },
    { beliefChurn: -1 },
  ])
    expect(() => history([cycle(1, metrics)])).toThrow()
  expect(() =>
    history([0, max, 0, max].map((n) => cycle(0, { cumulativeCorrections: n }))),
  ).toThrow()
  expect(() => history([1, 2].map((n) => cycle(n, { cycleTimeMs: Number.MAX_VALUE })))).toThrow()
  expect(() => history([1, 2].map((n) => cycle(n, { beliefChurn: 3e38 })))).toThrow()
  expect(() =>
    history([cycle(0, {}, [finding({ score: 3e38 }), finding({ score: 3e38 })])]),
  ).toThrow()
})
test("float sums distinguish negative zero, an empty window and a positive initial accumulator", () => {
  const r = history([cycle(0, { beliefChurn: -0, cycleTimeMs: -0 }, [finding({ score: -0 })])])
  expect(r.trends.avgBeliefChurn).toBe(-0)
  expect(r.trends.avgCycleTimeMs).toBe(-0)
  expect(r.digest.kinds[0]?.avgScore).toBe(0)
  expect(history([]).trends.avgBeliefChurn).toBe(0)
})
test("the history is detached from inputs and top findings do not alias recent reports", () => {
  const relatedIds = ["first"]
  const item = cycle(1, { beliefChurn: 0.1 }, [finding({ relatedIds, score: 0.1 })])
  const before = JSON.stringify(item)
  const r = history([item])
  expect(JSON.stringify(item)).toBe(before)
  relatedIds[0] = "changed"
  expect(r.digest.topFindings[0]?.relatedIds).toStrictEqual(["first"])
  expect(r.recent[0]?.findings[0]?.relatedIds).toStrictEqual(["first"])
  expect(r.recent[0]?.findings[0]?.relatedIds === r.digest.topFindings[0]?.relatedIds).toBe(false)
  expect(r.recent[0]?.findings[0]?.score).toBe(Math.fround(0.1))
})

test("a capped cycle cannot inflate retained findings with discarded metadata", () => {
  const entry = cycle(
    1,
    {},
    Array.from({ length: 6 }, (_, i) => finding({ title: "task " + i })),
  )
  const report = { ...entry.reflection.report, blockerFindings: 8, totalFindings: 8, capped: true }
  const output = history([{ ...entry, reflection: { ...entry.reflection, report } }])
  expect(output.digest.totalFindings).toBe(6)
  expect(output.digest.kinds[0]?.count).toBe(6)
  expect(output.recent[0]?.report.totalFindings).toBe(8)
})

test("unsigned count values and empty ratios do not retain a negative zero sign", () => {
  const s = history([
    cycle(0, { totalRecords: -0, rejectedCauses: -0, stableCauses: 1, suppressedHints: -0 }),
  ])
  expect(s.trends.recent[0]?.totalRecords).toBe(0)
  expect(s.trends.avgCausalRejectionRate).toBe(0)
  expect(s.trends.avgPolicySuppressionRate).toBe(0)
})

test("an unsigned reflection report canonicalizes every signed zero count", () => {
  const item = cycle(1)
  const report = {
    jobsRun: -0,
    blockerFindings: -0,
    contradictionFindings: -0,
    trendFindings: -0,
    totalFindings: -0,
    capped: false,
  }
  const r = history([{ ...item, reflection: { ...item.reflection, report } }])
  const normalized = r.recent[0]?.report
  expect(normalized?.jobsRun).toBe(0)
  expect(normalized?.blockerFindings).toBe(0)
  expect(normalized?.contradictionFindings).toBe(0)
  expect(normalized?.trendFindings).toBe(0)
  expect(normalized?.totalFindings).toBe(0)
})
