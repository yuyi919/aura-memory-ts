import { Schema } from "effect"
import { validId } from "./belief-input.ts"
import {
  MaintenanceCycle,
  MaintenanceHistoryInput,
  type MaintenanceHistoryReport,
  type MaintenanceTrendSnapshot,
  type ReflectionSummary,
} from "./generated/memory.ts"
import { dataFields, dataList } from "./list-input.ts"
import { count, finiteF32, summarizeTrends, trendSnapshot } from "./maintenance-metrics.ts"
import { findingLimit, summarizeReflections } from "./reflection-digest.ts"
import { textOf } from "./semantic-words.ts"

const decodeInput = Schema.decodeUnknownSync(
  Schema.Struct({ ...MaintenanceHistoryInput.fields, cycles: Schema.Array(Schema.Unknown) }),
  { onExcessProperty: "error" },
)
const decodeCycle = Schema.decodeUnknownSync(MaintenanceCycle, { onExcessProperty: "error" })

function identifier(value: string) {
  if (!validId(textOf(value))) throw new TypeError("Invalid maintenance identifier")
  return value
}

// @aura-source src/background_brain.rs:L564-L620
function readCycle(input: unknown, allowed: ReadonlySet<string>): MaintenanceCycle {
  const fields = dataFields(input)
  fields.metrics = dataFields(fields.metrics)
  const summary = dataFields(fields.reflection)
  summary.report = dataFields(summary.report)
  const list = dataList(summary.findings)
  if (list.length > findingLimit) throw new RangeError("Too many findings in a reflection")
  summary.findings = list.map((value) => {
    const f = dataFields(value)
    f.relatedIds = dataList(f.relatedIds)
    return f
  })
  fields.reflection = summary
  const { metrics, reflection } = decodeCycle(fields)
  if (
    identifier(metrics.timestamp) !== reflection.timestamp ||
    identifier(metrics.dominantPhase) !== reflection.dominantPhase
  )
    throw new TypeError("Mismatched maintenance cycle")
  textOf(reflection.digest)
  const { report } = reflection
  const capped = report.totalFindings > findingLimit
  if (
    report.totalFindings !==
      report.blockerFindings + report.contradictionFindings + report.trendFindings ||
    report.capped !== capped ||
    list.length !== Math.min(report.totalFindings, findingLimit)
  )
    throw new TypeError("Inconsistent reflection counts")
  const findings = reflection.findings.map((f) => {
    if (!allowed.has(f.namespace)) throw new TypeError("Finding outside maintenance scope")
    identifier(f.kind)
    identifier(f.title)
    textOf(f.detail)
    return { ...f, score: finiteF32(f.score), relatedIds: f.relatedIds.map(identifier) }
  })
  // @aura-source src/background_brain.rs:L578-L584
  const normalized = {
    jobsRun: count(report.jobsRun),
    blockerFindings: count(report.blockerFindings),
    contradictionFindings: count(report.contradictionFindings),
    trendFindings: count(report.trendFindings),
    totalFindings: count(report.totalFindings),
    capped,
  }
  return { metrics, reflection: { ...reflection, findings, report: normalized } }
}

// @aura-source src/maintenance_service.rs:L72-L76
// @aura-source src/maintenance_service.rs:L731-L740
// @aura-source src/maintenance_service.rs:L983-L992
// @aura-source src/aura.rs:L6652-L6676
export function summarizeMaintenanceHistory(
  input: MaintenanceHistoryInput,
): MaintenanceHistoryReport {
  const fields = dataFields(input)
  fields.namespaces = dataList(fields.namespaces)
  fields.cycles = dataList(fields.cycles)
  const decoded = decodeInput(fields)
  const { cycles, namespaces } = decoded
  const limit = Object.hasOwn(decoded, "limit") ? (decoded.limit ?? 8) : 8
  const allowed = new Set(namespaces.map(identifier))
  if (!allowed.size || allowed.size !== namespaces.length)
    throw new TypeError("Invalid maintenance scope")
  const kept = Math.min(16, Math.max(1, limit))
  const snapshots: MaintenanceTrendSnapshot[] = []
  const summaries: ReflectionSummary[] = []
  let previous: number | undefined
  for (const [i, value] of cycles.entries()) {
    const { metrics, reflection } = readCycle(value, allowed)
    const snapshot = trendSnapshot(metrics, previous)
    previous = snapshot.cumulativeCorrections
    if (i >= cycles.length - 32) snapshots.push(snapshot)
    if (i >= cycles.length - kept) summaries.push(reflection)
  }
  const digest = summarizeReflections(summaries)
  return { trends: summarizeTrends(snapshots), recent: summaries.toReversed(), digest }
}
