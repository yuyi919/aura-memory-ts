import { Schema } from "effect"
import { compareClusters } from "./belief-inspection.ts"
import { validId } from "./belief-input.ts"
import {
  ReflectionInput,
  type ReflectionReview,
  type ReflectionFinding,
  type MaintenanceTrendSnapshot,
  type MaintenanceTrendSummary,
  type ContradictionCluster,
} from "./generated/memory.ts"
import { dataFields, dataList } from "./list-input.ts"
import { appendTrend, finiteF32, summarizeTrends } from "./maintenance-metrics.ts"
import { captureSchedule, reviewDecodedSchedule } from "./maintenance-schedule.ts"
import { hasText } from "./model.ts"
import { findingLimit } from "./reflection-digest.ts"
import { formatTrustScore } from "./trust-decimal.ts"

const decode = Schema.decodeUnknownSync(ReflectionInput, { onExcessProperty: "error" })
const f32 = Math.fround

// @aura-source src/aura.rs:L6592-L6604
function readInput(input: ReflectionInput) {
  const fields = dataFields(input)
  fields.schedule = captureSchedule(fields.schedule)
  fields.metrics = dataList(fields.metrics).map(dataFields)
  const clusters = dataList(fields.clusters)
  if (clusters.length > 4) throw new RangeError("Expected up to four inspected clusters")
  fields.clusters = clusters.map((value) => {
    const c = dataFields(value)
    for (const key of ["beliefIds", "beliefKeys", "recordIds", "sharedTags"])
      c[key] = dataList(c[key])
    return c
  })
  const result = decode(fields)
  if (result.metrics.at(-1)?.timestamp !== result.schedule.at)
    throw new TypeError("Missing current reflection metrics")
  return result
}

function unique(values: readonly string[], used: Set<string>, validate: (v: string) => boolean) {
  for (const value of values) {
    if (!validate(value) || used.has(value))
      throw new TypeError("Invalid reflection cluster membership")
    used.add(value)
  }
}

// @aura-source src/epistemic_runtime.rs:L48-L61
// @aura-source src/epistemic_runtime.rs:L355-L369
// @aura-source src/maintenance_service.rs:L841-L881
function contradictions(clusters: readonly ContradictionCluster[], namespace: string) {
  const ids = new Set<string>(),
    beliefs = new Set<string>(),
    keys = new Set<string>(),
    records = new Set<string>(),
    labels = new Set<string>()
  let previous: ContradictionCluster | undefined
  const candidates: ReflectionFinding[] = []
  for (const c of clusters) {
    const size = c.beliefIds.length
    const volatility = finiteF32(c.avgVolatility)
    const mass = finiteF32(c.totalConflictMass)
    finiteF32(c.avgStability)
    if (
      c.namespace !== namespace ||
      (previous && compareClusters(previous, c) > 0) ||
      !size ||
      size !== c.beliefKeys.length ||
      c.unresolvedBeliefCount < 0 ||
      c.unresolvedBeliefCount > size ||
      c.highVolatilityBeliefCount < 0 ||
      c.highVolatilityBeliefCount > size ||
      c.avgVolatility < 0 ||
      c.avgVolatility > 1 ||
      c.avgStability < 0 ||
      c.totalConflictMass < 0 ||
      c.maxConflictMass < 0 ||
      finiteF32(c.maxConflictMass) > mass
    )
      throw new TypeError("Invalid reflection cluster")
    unique([c.id], ids, validId)
    unique(c.beliefIds, beliefs, validId)
    unique(c.beliefKeys, keys, hasText)
    unique(c.recordIds, records, validId)
    unique(c.sharedTags, labels, hasText)
    previous = c
    if (!c.unresolvedBeliefCount && mass === 0) continue
    if (!c.recordIds.length) throw new TypeError("Missing contradiction evidence")
    const tags = c.sharedTags.length ? c.sharedTags.join(", ") : "none"
    candidates.push({
      namespace,
      kind: "unresolved_contradiction",
      title: "Unresolved contradiction corridor with " + size + " beliefs",
      detail:
        "Avg volatility " +
        formatTrustScore(volatility) +
        ", conflict mass " +
        formatTrustScore(mass) +
        ", shared tags: " +
        tags +
        ".",
      relatedIds: [...c.beliefIds],
      score: f32(volatility + Math.min(mass, 1.5)),
      severity:
        volatility >= f32(0.45) || mass >= 1 ? "high" : volatility >= f32(0.2) ? "medium" : "low",
    })
  }
  return candidates.sort((a, b) => b.score - a.score)
}

// @aura-source src/maintenance_service.rs:L883-L908
function pressure(s: MaintenanceTrendSnapshot) {
  const base = f32(f32(s.volatileRecords) + f32(s.correctionEvents))
  const policy = f32(base + f32(s.policySuppressionRate * 10))
  return f32(policy + f32(s.causalRejectionRate * 10))
}

function direction(recent: readonly MaintenanceTrendSnapshot[]) {
  const first = recent[0],
    last = recent.at(-1)
  if (!first || !last || recent.length < 2) return "insufficient_data"
  const delta = f32(pressure(last) - pressure(first))
  return delta > 1 ? "worsening" : delta < -1 ? "improving" : "stable"
}

// @aura-source src/maintenance_service.rs:L921-L926
function millis(value: number) {
  if (Object.is(value, -0)) return "-0"
  if (value >= 2 ** 52) return BigInt(value).toString()
  return String(value % 2 === 0.5 ? Math.floor(value) : Math.round(value))
}

// @aura-source src/maintenance_service.rs:L909-L940
// @aura-issue UP-083 (docs/references/upstream-issues.md#up-083)
function trendFinding(
  trends: MaintenanceTrendSummary,
  namespace: string,
): ReflectionFinding | undefined {
  const trend = direction(trends.recent)
  const { avgBeliefChurn: churn, avgPolicySuppressionRate: suppression } = trends
  const worse = trend === "worsening"
  if (!worse && churn < f32(0.1) && suppression < f32(0.25)) return
  return {
    namespace,
    kind: "trend_tension",
    title: "Maintenance trend is " + trend + " with dominant phase " + trends.latestDominantPhase,
    detail:
      "Avg belief churn " +
      formatTrustScore(churn) +
      ", policy suppression " +
      formatTrustScore(suppression) +
      ", cycle time " +
      millis(trends.avgCycleTimeMs) +
      "ms.",
    relatedIds: [],
    score: finiteF32(f32(churn + suppression) + (worse ? 0.5 : 0)),
    severity: worse ? "high" : "medium",
  }
}

// @aura-source src/maintenance_service.rs:L774-L788
// @aura-source src/maintenance_service.rs:L942-L981
export function buildMaintenanceReflection(input: ReflectionInput): ReflectionReview {
  const { schedule, clusters, metrics } = readInput(input)
  const { namespace } = schedule
  const { blockers, reminders, overdueCount } = reviewDecodedSchedule(schedule)
  const candidates = contradictions(clusters, namespace)
  const conflicts = candidates.slice(0, 2)
  const snapshots: MaintenanceTrendSnapshot[] = []
  for (const row of metrics) appendTrend(snapshots, row)
  const trends = summarizeTrends(snapshots)
  const trend = trendFinding(trends, namespace)
  const findings = [...blockers, ...conflicts]
  if (trend) findings.push(trend)
  findings.sort((a, b) => b.score - a.score)
  const totalFindings = findings.length
  const report = {
    jobsRun: 3,
    blockerFindings: blockers.length,
    contradictionFindings: conflicts.length,
    trendFindings: trend ? 1 : 0,
    totalFindings,
    capped: totalFindings > findingLimit,
  }
  const digest = totalFindings
    ? totalFindings +
      " reflection finding(s): " +
      findings
        .slice(0, 2)
        .map((f) => f.title)
        .join("; ")
    : "No significant reflection findings this cycle."
  return {
    reminders,
    overdueCount,
    contradictionCount: candidates.length,
    summary: {
      timestamp: schedule.at,
      dominantPhase: trends.latestDominantPhase,
      report,
      findings: findings.slice(0, findingLimit),
      digest,
    },
  }
}
