import { safeMergeGuard, selectMerge } from "./consolidation.ts"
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
import { maintenancePairs } from "./maintenance-pairs.ts"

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

function atom(value: unknown) {
  if (typeof value === "string") return value.length + ":" + value
  if (
    value === null ||
    value === undefined ||
    typeof value === "number" ||
    typeof value === "boolean"
  )
    return String(value) + "|"
  throw new TypeError("Expected a scalar maintenance field")
}

function fields(metadata: Record<string, unknown>) {
  const keys = Object.keys(metadata).sort()
  let key = atom(keys.length)
  for (const name of keys) {
    const value = metadata[name]
    key += atom(name) + (Object.is(value, -0) ? "-0|" : atom(value))
  }
  return key
}

// @aura-source src/record.rs:L35-L114
// @aura-issue UP-001 (docs/references/upstream-issues.md#up-001)
function classKey(item: MaintenanceRecord) {
  const { evidence, ...first } = item
  const { record: signals, ...metadata } = evidence
  const { row, ...weights } = signals
  const { record, level, salience, sourceType } = row.graph
  const tags = ownField(record, "tags")
  return (
    atom(record.content) +
    atom(tags?.length) +
    (tags ?? []).map(atom).join("") +
    atom(ownField(record, "validFrom")) +
    atom(ownField(record, "validUntil")) +
    atom(level) +
    atom(salience) +
    atom(sourceType) +
    fields(first) +
    fields(metadata) +
    fields(weights)
  )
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
  const { checked, indexed } = maintenancePairs(
    input.records.map((item) => item.evidence.record.row.graph.record.content),
  )
  const blocked = excluded(input, at, taskTag)
  const safe = safeMergeGuard(rows.values())
  const last = new Map<string, string>()
  const next = new Map<string, string>()
  for (const [id, item] of entries) {
    const graph = item.evidence.record.row.graph
    if (blocked.has(id) || !indexed.has(graph.record.content) || !safe(graph, graph)) continue
    const key = classKey(item)
    const previous = last.get(key)
    if (previous !== undefined) next.set(previous, id)
    last.set(key, id)
  }
  // Visit surviving left endpoints in the original global order, even for interleaved classes.
  for (const left of rows.keys()) {
    for (
      let right = next.get(left);
      right !== undefined && entries.has(left);
      right = next.get(right)
    ) {
      const a = entries.get(left),
        b = entries.get(right)
      if (!a || !b || !sameEvidence(a, b)) throw new Error("Mismatched maintenance evidence")
      const x = a.evidence.record.row.graph,
        y = b.evidence.record.row.graph
      if (!safe(x, y)) throw new Error("Invalid maintenance equivalence class")
      const choice = selectMerge(x, y)
      if (!choice) throw new Error("Expected an eligible maintenance duplicate")
      const isolated = new Map([
        [left, x],
        [right, y],
      ])
      const plan = planMutation(input.namespace, isolated, { kind: "merge", ...choice })
      const { keepId, removeId } = choice
      const keep = entries.get(keepId)
      const graph = plan?.updated[0]
      if (!keep || !graph || graph.record.id !== keepId || plan.updated.length !== 1)
        throw new Error("Expected an isolated duplicate")
      entries.set(keepId, withDecayRow(keep, { ...keep.evidence.record.row, graph }))
      entries.delete(removeId)
      mergedIds.push(removeId)
    }
  }
  const consolidation: ConsolidationReport = {
    checked,
    merged: mergedIds.length,
    mergedIds,
    failures: [],
  }
  return { entries, consolidation }
}
