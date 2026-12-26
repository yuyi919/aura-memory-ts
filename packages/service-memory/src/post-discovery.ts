import { visibleEvidence } from "./discovery-input.ts"
import type {
  MaintenanceRecord,
  PostDiscoveryPreview,
  PostDiscoveryWindow,
  ScheduleWindow,
} from "./generated/memory.ts"
import { compareUtf8 } from "./lexical.ts"
import { ownField } from "./list-input.ts"
import { previewMaintenanceArchival } from "./maintenance-archival.ts"
import { discoverCrossConnections } from "./maintenance-connections.ts"
import { maintenanceTime, readMaintenanceWindow, withDecayRow } from "./maintenance-input.ts"
import { pruneRemovedEdges } from "./maintenance-lifecycle.ts"
import { reviewDecodedSchedule } from "./maintenance-schedule.ts"
import { consolidateMaintenance } from "./post-consolidation.ts"

// @aura-source src/maintenance_service.rs:L574-L604
function archive(
  input: PostDiscoveryWindow,
  entries: ReadonlyMap<string, MaintenanceRecord>,
  instant: number,
) {
  const records = [...entries.values()]
  if (ownField(input, "archivalEnabled") === false)
    return { records, archivedIds: [], missingCompletionIds: [] }
  const rules = ownField(input, "rules")
  const completedRules = ownField(input, "completedRules")
  const identityTags = ownField(input, "identityTags")
  const result = previewMaintenanceArchival({
    namespace: input.namespace,
    at: input.at,
    ...(rules === undefined ? {} : { rules }),
    ...(completedRules === undefined ? {} : { completedRules }),
    ...(identityTags === undefined ? {} : { identityTags }),
    // @aura-issue UP-113 (docs/references/upstream-issues.md#up-113)
    records: records
      .filter((item) => visibleEvidence(item.evidence, instant))
      .map(
        ({
          evidence: {
            record: { row },
            createdAt,
          },
          status,
          timestamp,
          createdAtMetadata,
          completedAt,
        }) => ({
          row,
          createdAt,
          status,
          timestamp,
          createdAtMetadata,
          completedAt,
        }),
      ),
  })
  const removed = new Set(result.removedIds)
  return {
    archivedIds: result.removedIds,
    missingCompletionIds: result.missingCompletionIds,
    records: removed.size
      ? records
          .filter((item) => !removed.has(item.evidence.record.row.graph.record.id))
          .map((item) => withDecayRow(item, pruneRemovedEdges(item.evidence.record.row, removed)))
      : records,
  }
}

// @aura-source src/background_brain.rs:L1101-L1162
export function maintenanceSchedule(
  namespace: string,
  at: string,
  taskTag: string,
  visible: readonly MaintenanceRecord[],
): ScheduleWindow {
  const tasks = visible.map(
    ({
      evidence: {
        record: {
          row: { graph },
        },
      },
      status,
      dueDate,
      description,
      completed,
    }) => {
      const { record, strength } = graph
      const salience = ownField(graph, "salience")
      if (salience === undefined) throw new TypeError("Missing maintenance salience")
      return {
        namespace,
        id: record.id,
        content: record.content,
        tags: ownField(record, "tags") ?? [],
        status,
        dueDate,
        description,
        completed,
        strength,
        salience,
      }
    },
  )
  return { namespace, at, taskTag, tasks }
}

// @aura-source src/maintenance_service.rs:L518-L619
export function previewPostDiscovery(input: PostDiscoveryWindow): PostDiscoveryPreview {
  const current = readMaintenanceWindow(input)
  const { namespace, at } = current
  const instant = maintenanceTime(at)
  const taskTag = ownField(current, "taskTag") ?? "scheduled-task"
  const { entries, consolidation } = consolidateMaintenance(current, instant, taskTag)
  const { records, archivedIds, missingCompletionIds } = archive(current, entries, instant)
  // @aura-issue UP-112 (docs/references/upstream-issues.md#up-112)
  const visible = records.filter((item) => visibleEvidence(item.evidence, instant))
  const tasks = reviewDecodedSchedule(maintenanceSchedule(namespace, at, taskTag, visible))
  const connections =
    ownField(current, "synthesisEnabled") === false
      ? []
      : discoverCrossConnections({
          namespace,
          records: visible.map((item) => item.evidence.record.row.graph),
        })
  return {
    consolidation,
    archivedIds,
    archived: archivedIds.length,
    missingCompletionIds,
    removedIds: [...archivedIds, ...consolidation.mergedIds].sort(compareUtf8),
    records,
    tasks,
    connections,
  }
}
