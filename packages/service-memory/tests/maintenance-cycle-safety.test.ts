import { Effect } from "effect"
import { expect, test } from "vite-plus/test"
import cycleIssues from "../../../fixtures/golden/phase-4/maintenance-cycle-issues.json" with { type: "json" }
import {
  detectInsights,
  previewMaintenance,
  previewPostDiscovery,
  type MaintenanceRequest,
  type MaintenanceRecord,
  type MaintenanceRun,
  type BeliefRound,
  type WinnerVerdict,
} from "../src/index.ts"
import { maintenanceRow, postWindow, withGraph } from "./post-input.ts"
import { f32Hex } from "./float-fixture.ts"

const cycleAt = 1_772_280_000
function cycleDebt(round: BeliefRound): WinnerVerdict[] {
  return round.beliefs.flatMap(({ namespace, beliefId, winnerId }) =>
    winnerId ? [{ namespace, beliefId, winnerId, worldVerdict: "EvidenceDebt" }] : [],
  )
}
function campaign(records: readonly MaintenanceRecord[], cycle = "1"): MaintenanceRequest {
  return { window: postWindow(...records), cycle, decayEnabled: false, insightsEnabled: false }
}
function runCycle(request: MaintenanceRequest, previous?: MaintenanceRun) {
  return Effect.runPromise(previewMaintenance(request, cycleDebt, previous))
}
function promotion(id: string, start: number | null, end: number | null, peer = false) {
  const base = maintenanceRow(
    id,
    peer ? "Payment confirmation has been revoked" : "Payment confirmation is required",
  )
  return withGraph(
    {
      ...base,
      evidence: {
        ...base.evidence,
        record: {
          ...base.evidence.record,
          supportMass: 0,
          semanticType: peer ? "contradiction" : "fact",
        },
      },
    },
    (g) => ({
      ...g,
      level: 2,
      strength: Math.fround(0.95),
      activationCount: peer ? 0 : 23,
      record: {
        ...g.record,
        tags: ["billing", "rollout"],
        ...(start === null ? {} : { validFrom: start }),
        ...(end === null ? {} : { validUntil: end }),
      },
    }),
  )
}

for (const { name, input, expected } of cycleIssues.cases) {
  test("UP-113 only current records can participate in promotion " + name, async () => {
    const a = promotion("000000000001", input.start, input.end)
    const b = promotion("000000000002", input.peerStart, input.peerEnd, true)
    const {
      report: { post, lifecycle },
    } = await runCycle(campaign(input.conflict ? [b, a] : [a]))
    const saved = post.records[0]?.evidence.record
    if (!saved) throw new Error("Lost primary record")
    const actual = {
      level: saved.row.graph.level,
      volatility: f32Hex(saved.volatility),
      conflictMass: saved.conflictMass,
      promoted: lifecycle.reflect.promoted,
      totalConflictLinks: lifecycle.epistemic.totalConflictLinks,
      visible: lifecycle.records.some((r) => r.row.graph.record.id === "000000000001"),
    }
    if (name === "live" || name === "hot-conflict") expect(actual).toStrictEqual(expected)
    else if (input.conflict) {
      expect(expected.level).toBe(2)
      expect(expected.totalConflictLinks).toBe(2)
      expect(actual).toStrictEqual({
        visible: true,
        level: 3,
        conflictMass: 0,
        promoted: 1,
        totalConflictLinks: 0,
        volatility: "00000000",
      })
      expect(post.records[1]).toStrictEqual(b)
    } else {
      expect(expected.visible).toBe(false)
      expect(expected.promoted).toBe(1)
      expect(actual).toStrictEqual({
        visible: false,
        level: 2,
        conflictMass: 0,
        promoted: 0,
        totalConflictLinks: 0,
        volatility: "00000000",
      })
      expect(post.records[0]).toStrictEqual(a)
    }
  })
}

test("inactive cache entries are preserved without displacing current evidence", () => {
  const now = withGraph(maintenanceRow("now", "Active evidence"), (g) => ({
    ...g,
    record: { ...g.record, tags: ["cache"] },
  }))
  const future = withGraph({ ...now, evidence: { ...now.evidence, createdAt: 20 } }, (g) => ({
    ...g,
    record: { ...g.record, id: "future", validFrom: cycleAt + 1 },
  }))
  const past = withGraph(now, (g) => ({
    ...g,
    record: { ...g.record, id: "past", validUntil: cycleAt },
  }))
  const input = postWindow(now, past, future)
  const rule = { tag: "cache", maxAgeDays: 1, keepRecent: 1 }
  expect(previewPostDiscovery({ ...input, rules: [rule] }).removedIds).toStrictEqual([])
  expect(
    previewPostDiscovery({ ...input, rules: [{ ...rule, keepRecent: 0 }] }).removedIds,
  ).toStrictEqual(["now"])
})

test("explicit contradictory evidence cannot silently back a promotion or inject permanent graph links", async () => {
  const a = promotion("a", null, null),
    b = promotion("b", null, null)
  const request = campaign([a, b])
  const { report } = await runCycle({
    ...request,
    window: {
      ...request.window,
      contradictions: [
        { left: "a", right: "b" },
        { left: "b", right: "a" },
      ],
    },
  })
  expect(report.lifecycle.epistemic.totalConflictLinks).toBe(2)
  expect(report.lifecycle.epistemic.totalSupportLinks).toBe(0)
  expect(report.lifecycle.reflect.promoted).toBe(0)
  expect(report.lifecycle.reflect.blockedConflict).toBe(2)
  for (const r of report.post.records) {
    expect(r.evidence.record.row.graph.connections).toStrictEqual([])
    expect(r.evidence.record.row.graph.connectionTypes).toStrictEqual([])
  }
  expect(report.inspection.summary.unresolved).toBe(1)
  expect(report.current.reflection.report.contradictionFindings).toBe(1)
})

function timeline(chains = 1, domains = 1, archive = false) {
  return Array.from({ length: chains }, (_, i) =>
    [0, 1].flatMap((n) => {
      const start = 10 + 1_600_000 * i
      const id = "a" + i + "-" + n
      const cause = withGraph(maintenanceRow(id, "Run migration " + i), (g) => ({
        ...g,
        record: { ...g.record, tags: ["audit", "domain-" + (i % domains), "zone-" + i] },
      }))
      const effect = withGraph(
        maintenanceRow("e" + i + "-" + n, "Migration completed " + i),
        (g) => ({ ...g, causedById: id, record: { ...g.record, tags: ["result-" + i] } }),
      )
      return [
        { ...cause, lastActivated: start, evidence: { ...cause.evidence, createdAt: start } },
        {
          ...effect,
          lastActivated: start + 800000,
          evidence: { ...effect.evidence, createdAt: start + 800000, metadataOutcome: "positive" },
          ...(archive ? { status: "completed", completedAt: "2025-12-12T00:00:00Z" } : {}),
        },
      ]
    }),
  ).flat()
}
function strategy(chains = 1, domains = 1, archive = false): MaintenanceRequest {
  const request = campaign(timeline(chains, domains, archive))
  return {
    ...request,
    window: {
      ...request.window,
      consolidationEnabled: false,
      completedRules: [{ tag: "result-0", maxAgeDays: 1 }],
    },
  }
}

test("maintenance quotas run after policy selection, 3 per domain and 10 overall", async () => {
  const first = await runCycle(strategy(5))
  expect(first.report.discovery.policy.stable).toBe(5)
  expect(first.report.hints).toHaveLength(3)
  const mixed = await runCycle(strategy(15, 4))
  expect(mixed.report.discovery.policy.stable).toBe(15)
  expect(mixed.report.hints).toHaveLength(10)
  for (const { domain } of mixed.report.hints)
    expect(mixed.report.hints.filter((h) => h.domain === domain).length <= 3).toBe(true)
})
test("archival retires current advice and pressure but preserves prior explicit corrections", async () => {
  const input = strategy(2, 2)
  const baseline = await runCycle(input)
  const other = baseline.report.discovery.policy.hints.find((h) => h.domain === "audit/domain-1")
  if (!other) throw new Error("Missing unrelated policy")
  const { id, key, namespace, lastUpdated } = other
  const changed = await runCycle(
    {
      ...strategy(2, 2, true),
      cycle: "2",
      retractions: [{ target: { id, key, namespace, lastUpdated }, reason: "Withdraw other rule" }],
    },
    baseline,
  )
  expect(changed.report.discovery.policy.stable).toBe(1)
  expect(changed.report.post.archived).toBe(2)
  expect(changed.report.hints).toStrictEqual([])
  expect(changed.report.inspection.summary.totalBeliefs).toBe(0)
  const back = await runCycle({ ...input, cycle: "3" }, changed)
  expect(back.report.discovery.stability.belief.retained).toBe(0)
  expect(back.report.hints.map((h) => h.domain)).toStrictEqual(["audit/domain-0"])
  expect(back.report.current.metrics.cumulativeCorrections).toBe(1)
  expect(back.policyRetractions()).toStrictEqual(changed.policyRetractions())
})

test("one prior can be forked without sharing later corrections or half-completed decisions", async () => {
  const input = strategy()
  const first = await runCycle(input)
  const source = first.report.discovery.causal.patterns[0]
  if (!source) throw new Error("Missing cause")
  const { namespace, id, key } = source
  const target = { namespace, id, key }
  const invalidations = [{ target, reason: "Unverified dependency" }]
  const next = { ...input, cycle: "2" }
  let fail = true
  const retry = previewMaintenance(
    { ...next, invalidations },
    (round) => {
      if (fail) {
        fail = false
        throw new Error("Sensitive detail")
      }
      return cycleDebt(round)
    },
    first,
  )
  target.key = "host change"
  const failure = await Effect.runPromise(Effect.flip(retry))
  expect(failure._tag).toBe("AlgorithmError")
  expect(failure.reason.includes("Sensitive detail")).toBe(false)
  expect(first.invalidations()).toStrictEqual([])
  const [left, right, other] = await Promise.all([
    Effect.runPromise(retry),
    Effect.runPromise(retry),
    runCycle(next, first),
  ])
  expect(left === right).toBe(false)
  expect(left.report).toStrictEqual(right.report)
  expect(left.report.hints).toHaveLength(0)
  expect(left.invalidations()[0]?.key).toBe(key)
  expect(other.report.hints).toHaveLength(1)
  expect(other.invalidations()).toStrictEqual([])
  expect(other.report.history.trends.totalCorrectionsInWindow).toBe(0)
  expect(Reflect.set(left.report.current.metrics, "beliefChurn", 4)).toBe(false)
  expect(
    Reflect.set(
      left.report.post.records[0]?.evidence.record.row.graph.record ?? {},
      "content",
      "changed",
    ),
  ).toBe(false)
  expect(Reflect.set(left.invalidations()[0] ?? {}, "reason", "changed")).toBe(false)
  expect(Reflect.set(left, "cycle", "100")).toBe(false)
  expect(
    (
      await Effect.runPromise(
        Effect.flip(previewMaintenance({ ...next, invalidations }, cycleDebt, first)),
      )
    )._tag,
  ).toBe("AlgorithmError")
  expect(first.invalidations()).toStrictEqual([])

  let state = left
  for (let i = 3; i <= 33; i++) state = await runCycle(campaign([], String(i)), state)
  expect(state.report.history.digest.summaryCount).toBe(8)
  expect(state.report.history.trends.snapshotCount).toBe(32)
  expect(state.report.history.trends.recent[0]?.correctionEvents).toBe(1)
  expect(state.report.history.trends.totalCorrectionsInWindow).toBe(1)
  const resumed = await runCycle({ ...input, cycle: "34" }, state)
  expect(resumed.report.history.trends.totalCorrectionsInWindow).toBe(0)
  expect(resumed.report.hints).toHaveLength(0)
  expect(resumed.report.discovery.causal.patterns).toHaveLength(0)
})

test("maintenance snapshots the full request before evaluation", async () => {
  const request = strategy()
  const row = request.window.records[1]
  if (!row) throw new Error("Missing evidence")
  const cold = previewMaintenance(request, (round) => {
    Reflect.set(request.window, "records", [])
    return cycleDebt(round)
  })
  expect(Reflect.set(row.evidence, "metadataOutcome", "negative")).toBe(true)
  expect(Reflect.set(row.evidence.record.row.graph, "causedById", "other")).toBe(true)
  const first = await Effect.runPromise(cold)
  expect(first.report.discovery.causal.extraction.explicitCount).toBe(2)
  expect(first.report.post.records).toHaveLength(4)
  expect(first.report.hints).toHaveLength(1)
  expect((await Effect.runPromise(cold)).report).toStrictEqual(first.report)
  expect((await runCycle(request)).report.post.records).toHaveLength(0)
})

test("same f64 epoch second still enforces nondecreasing nanosecond archival instants", async () => {
  const q = campaign([], "0")
  const start = await runCycle({
    ...q,
    window: { ...q.window, at: "2026-02-28T12:00:00.000000002Z" },
  })
  const backwards = {
    ...q,
    window: { ...q.window, at: "2026-02-28T12:00:00.000000001Z" },
    cycle: "1",
  }
  expect(
    (await Effect.runPromise(Effect.flip(previewMaintenance(backwards, cycleDebt, start))))._tag,
  ).toBe("InputError")
  const max = await runCycle(
    {
      ...backwards,
      window: { ...q.window, at: "2026-02-28T13:00:00.000000002+01:00" },
      cycle: "18446744073709551615",
    },
    start,
  )
  expect(max.report.history.trends.snapshotCount).toBe(2)
})

test("only the exact preceding run may resume, with increasing cycles and the same authorized scope", async () => {
  const req = campaign([])
  const baseline = await runCycle(req)
  const { namespace, cycle, report } = baseline
  const fake = { namespace, cycle, report } as MaintenanceRun
  const impostor = Object.create(baseline) as MaintenanceRun
  const next = { ...req, cycle: "2" }
  for (const [r, prior] of [
    [req, baseline],
    [next, fake],
    [next, impostor],
    [{ ...next, window: { ...next.window, namespace: "foreign" } }, baseline],
    [
      {
        ...next,
        window: {
          ...next.window,
          records: [maintenanceRow("missing", "partial")],
          contradictions: [{ left: "missing", right: "b" }],
        },
      },
      baseline,
    ],
    ...["01", "-1", "1 ", "18446744073709551616"].map(
      (cycle) => [{ ...req, cycle }, baseline] as const,
    ),
  ] as const)
    expect(
      (await Effect.runPromise(Effect.flip(previewMaintenance(r, cycleDebt, prior))))._tag,
    ).toBe("InputError")
})

test("late failures cannot leak mutable discovery or apply commands to their parent", async () => {
  const input = strategy()
  const baseline = await runCycle(input)
  const source = baseline.report.discovery.policy.hints[0]
  if (!source) throw new Error("Missing policy")
  const { id, key, namespace, lastUpdated } = source
  const change = {
    ...input,
    cycle: "2",
    retractions: [{ target: { id, key, namespace, lastUpdated }, reason: "withdraw" }],
  }
  const bad = {
    ...change,
    window: { ...input.window, rules: [{ tag: "", keepRecent: 0, maxAgeDays: 1 }] },
  }
  expect(
    (await Effect.runPromise(Effect.flip(previewMaintenance(bad, cycleDebt, baseline))))._tag,
  ).toBe("AlgorithmError")
  expect(
    (await Effect.runPromise(Effect.flip(previewMaintenance(change, () => [], baseline))))._tag,
  ).toBe("AlgorithmError")
  expect(baseline.policyRetractions()).toHaveLength(0)
  const repaired = await runCycle(change, baseline)
  expect(repaired.policyRetractions()).toHaveLength(1)
  expect(repaired.report.hints).toHaveLength(0)
  expect(baseline.report.hints).toHaveLength(1)
})

test("entry capture rejects accessors, holes and omitted evidence before running the classifier", async () => {
  const q = strategy()
  let calls = 0
  const hostile = Object.defineProperty({ ...q }, "cycle", {
    get() {
      calls++
      return "1"
    },
  })
  const nested = Object.defineProperty({}, "key", {
    get() {
      calls++
      return "key"
    },
    enumerable: true,
  })
  const owner = Object.assign(Object.create({ decayEnabled: true }), q) as MaintenanceRequest
  const invalids: unknown[] = [
    hostile,
    owner,
    { ...q, cycles: "1" },
    { ...q, nonIdentityTags: Array<string>(1) },
    { ...q, window: { ...q.window, records: Array<MaintenanceRecord>(1) } },
    { ...q, retractions: [{ reason: "x", target: nested }] },
    { ...q, window: { ...q.window, records: [{ evidence: { createdAt: 5 } }] } },
  ]
  for (const bad of invalids) {
    const e = await Effect.runPromise(
      Effect.flip(
        previewMaintenance(bad as MaintenanceRequest, () => {
          calls++
          return []
        }),
      ),
    )
    expect(e._tag).toBe("InputError")
  }
  expect(calls).toBe(0)
})
test("inactive records keep evidence and shield duplicates via incoming links, removed targets are pruned", async () => {
  const text = "Two parties confirmed the bill of sale for the same vehicle."
  const a = maintenanceRow("a", text),
    b = maintenanceRow("b", text)
  const lost = withGraph(maintenanceRow("lost", "Old entry"), (g) => ({ ...g, strength: 0 }))
  const invisible = withGraph(promotion("z", cycleAt + 1, null), (g) => ({
    ...g,
    connections: [
      { id: "a", weight: 0.1 },
      { id: "lost", weight: 0.8 },
    ],
    connectionTypes: [{ id: "lost", kind: "causal" }],
  }))
  const r = {
    ...invisible,
    evidence: {
      ...invisible.evidence,
      record: { ...invisible.evidence.record, previousConfidence: 0.4 },
    },
  }
  const req = campaign([a, b, lost, r])
  const window = { ...req.window, contradictions: [{ left: "lost", right: "b" }] }
  const { report } = await runCycle({ ...req, window, decayEnabled: true, insightsEnabled: true })
  expect(report.lifecycle.totalRecords).toBe(3)
  expect(report.current.metrics.totalRecords).toBe(4)
  expect(report.removedIds).toStrictEqual(["lost"])
  expect(report.post.consolidation.merged).toBe(0)
  const last = report.post.records.at(-1)?.evidence.record
  expect(last?.previousConfidence).toBe(0.4)
  expect(last?.row.graph.connectionTypes).toStrictEqual([])
  expect(last?.row.graph.connections).toStrictEqual([{ id: "a", weight: Math.fround(0.1) }])
  expect(last?.row.graph.level).toBe(2)
  expect(report.insights?.insights.some((s) => s.recordIds.includes("z"))).toBe(false)
})

for (const tag of ["user-profile", "custom-permanent"]) {
  test(
    "identity labels guard against spurious decay risks without rewriting host flags " + tag,
    async () => {
      const p = withGraph(maintenanceRow("p", "Keep this identity record"), (g) => ({
        ...g,
        strength: Math.fround(0.07),
        record: { ...g.record, tags: [tag] },
      }))
      const other = withGraph(maintenanceRow("z", "Unprotected note"), (g) => ({
        ...g,
        strength: Math.fround(0.14),
      }))
      const window = postWindow(p, other)
      const { report } = await runCycle({
        window: { ...window, ...(tag === "user-profile" ? {} : { identityTags: [tag] }) },
        cycle: "1",
      })
      expect(report.post.records[0]?.evidence.record.row.archiveProtected).toBe(false)
      expect(report.post.records[0]?.evidence.record.row.graph.strength).toBe(Math.fround(0.07))
      expect(
        report.insights?.insights
          .filter((s) => s.insightType === "decay_risks")
          .map((s) => s.recordIds),
      ).toStrictEqual([["z"]])
      const disabled = await runCycle({
        window: { ...window, identityTags: [] },
        cycle: "1",
        decayEnabled: false,
      })
      expect(
        disabled.report.insights?.insights.find((s) => s.insightType === "decay_risks")?.recordIds,
      ).toStrictEqual(["p", "z"])
    },
  )
}

function withHostDefault<T>(key: string, value: unknown, read: () => T) {
  if (Object.hasOwn(Object.prototype, key)) throw new Error("Unexpected host field")
  try {
    Object.defineProperty(Object.prototype, key, { configurable: true, writable: true, value })
    return read()
  } finally {
    Reflect.deleteProperty(Object.prototype, key)
  }
}
test("repeated maintenance cannot invent a cluster from inherited labels", () => {
  const rows = ["a", "b", "c"].map((id) =>
    withGraph(maintenanceRow(id, "No implicit tags " + id), (g) => {
      const { tags: _tags, ...record } = g.record
      return { ...g, record }
    }),
  )
  const cold = previewMaintenance({ window: postWindow(...rows), cycle: "1" }, cycleDebt)
  const first = Effect.runSync(cold).report
  const later = withHostDefault("tags", ["synthesized"], () => Effect.runSync(cold).report)
  expect(first.insights?.insights.some((s) => s.insightType === "cluster")).toBe(false)
  expect(later).toStrictEqual(first)
})

function probeLabels(score: number, omit = false) {
  const rows = ["a", "b", "c"].map((id) =>
    withGraph(maintenanceRow(id, "Insight source " + id), (g) => {
      const { salience: _salience, ...rest } = g
      return {
        ...rest,
        ...(omit ? {} : { salience: 0.5 }),
        strength: score,
        record: { ...g.record, tags: [id] },
        ...(id === "c" ? { causedById: "a" } : {}),
        ...(id === "a"
          ? {
              connections: [{ id: "b", weight: 0.85 }],
              connectionTypes: [{ id: "b", kind: "associative" }],
            }
          : {}),
      }
    }),
  )
  return {
    namespace: "ops",
    at: cycleAt,
    records: rows.map(
      ({
        evidence: {
          record: { row, semanticType },
        },
        activationVelocity,
        lastActivated,
      }) => ({ row, semanticType, activationVelocity, lastActivated }),
    ),
  }
}

test("inherited parents cannot hide either a chain or a surprising relationship", () => {
  const q = probeLabels(0.85)
  const first = detectInsights(q)
  const next = withHostDefault("causedById", "a", () => detectInsights(q))
  expect(first.insights.some((s) => s.insightType === "causal_chain")).toBe(true)
  expect(first.insights.some((s) => s.insightType === "serendipity")).toBe(true)
  expect(next).toStrictEqual(first)
})
test("implicit salience cannot cross the cross-domain importance threshold", () => {
  const q = probeLabels(0.45, true)
  const first = detectInsights(q)
  const next = withHostDefault("salience", 1, () => detectInsights(q))
  expect(first.insights.some((s) => s.insightType === "serendipity")).toBe(false)
  expect(next).toStrictEqual(first)
})
