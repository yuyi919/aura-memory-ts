import { consolidationThreshold, safeMergeGuard, selectMerge } from "./consolidation.ts"
import { lifecycleProtected } from "./decay.ts"
import { visibleEvidence } from "./discovery-input.ts"
import type {
  ConsolidationReport,
  MaintenanceRecord,
  PostDiscoveryWindow,
} from "./generated/memory.ts"
import { planMutation } from "./graph-mutation.ts"
import { ownField } from "./list-input.ts"
import { recordId, withDecayRow } from "./maintenance-input.ts"
import { identityLabels } from "./maintenance-lifecycle.ts"
import { NgramIndex } from "./ngram.ts"

function sameFields(a: Record<string, unknown>, b: Record<string, unknown>) {
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && Object.is(a[key], b[key]))
  )
}

// @aura-source src/record.rs:L35-L114
function sameEvidence(a: MaintenanceRecord, b: MaintenanceRecord) {
  const { evidence: left, ...first } = a,
    { evidence: right, ...second } = b
  const { record: x, ...xMeta } = left,
    { record: y, ...yMeta } = right
  const { row: _x, ...xSignals } = x,
    { row: _y, ...ySignals } = y
  return sameFields(first, second) && sameFields(xMeta, yMeta) && sameFields(xSignals, ySignals)
}

// @aura-source src/guards.rs:L131-L144
// @aura-issue UP-001 (docs/references/upstream-issues.md#up-001)
function excluded(input: PostDiscoveryWindow, at: number, taskTag: string) {
  const protectedIds = new Set(input.contradictions.flatMap(({ left, right }) => [left, right]))
  const labels = identityLabels(ownField(input, "identityTags"))
  const tasks = new Set([
    taskTag,
    "scheduled-task",
    "todo-item",
    ...(ownField(input, "completedRules") ?? []).map((rule) => rule.tag),
  ])
  for (const item of input.records) {
    const { evidence } = item
    const { row } = evidence.record
    const { record } = row.graph
    if (
      !visibleEvidence(evidence, at) ||
      lifecycleProtected(row) ||
      ownField(record, "pinned") !== false ||
      (ownField(row.graph, "salience") ?? 1) >= Math.fround(0.7) ||
      (ownField(record, "tags") ?? []).some((tag) => labels.has(tag) || tasks.has(tag)) ||
      item.dueDate !== null ||
      item.completed !== null ||
      item.completedAt !== null ||
      item.status !== null
    )
      protectedIds.add(record.id)
  }
  return protectedIds
}

// @aura-source src/maintenance_service.rs:L531-L555
// @aura-source src/consolidation.rs:L16-L151
export function consolidateMaintenance(input: PostDiscoveryWindow, at: number, taskTag: string) {
  const entries = new Map(input.records.map((item) => [recordId(item), item]))
  const mergedIds: string[] = []
  if (ownField(input, "consolidationEnabled") === false)
    return { entries, consolidation: { checked: 0, merged: 0, mergedIds, failures: [] } }
  const rows = new Map(
    input.records.map((item) => [recordId(item), item.evidence.record.row.graph]),
  )
  const index = new NgramIndex()
  for (const [id, g] of rows) index.add(id, g.record.content)
  const pairs = index.pairsInIndexOrder(consolidationThreshold)
  const blocked = excluded(input, at, taskTag)
  const safe = safeMergeGuard(rows.values())
  for (const { left, right } of pairs) {
    if (blocked.has(left) || blocked.has(right)) continue
    const a = entries.get(left),
      b = entries.get(right)
    if (!a || !b || !sameEvidence(a, b)) continue
    const x = a.evidence.record.row.graph,
      y = b.evidence.record.row.graph
    if (!safe(x, y)) continue
    const choice = selectMerge(x, y)
    if (!choice) continue
    const plan = planMutation(input.namespace, rows, { kind: "merge", ...choice })
    const { keepId, removeId } = choice
    const keep = entries.get(keepId)
    const graph = plan?.updated[0]
    if (!keep || !graph || graph.record.id !== keepId || plan.updated.length !== 1)
      throw new Error("Expected an isolated duplicate")
    rows.set(keepId, graph)
    entries.set(keepId, withDecayRow(keep, { ...keep.evidence.record.row, graph }))
    entries.delete(removeId)
    rows.delete(removeId)
    mergedIds.push(removeId)
  }
  const consolidation: ConsolidationReport = {
    checked: pairs.length,
    merged: mergedIds.length,
    mergedIds,
    failures: [],
  }
  return { entries, consolidation }
}
