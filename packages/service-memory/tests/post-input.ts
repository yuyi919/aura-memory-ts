import type { GraphRecord, MaintenanceRecord, PostDiscoveryWindow } from "../src/index.ts"

export const postClock = "2026-02-28T12:00:00Z"

export function maintenanceRow(id: string, content: string): MaintenanceRecord {
  return {
    evidence: {
      createdAt: 10,
      record: {
        row: {
          graph: {
            record: { id, content, namespace: "ops", tags: [], pinned: false },
            level: 1,
            strength: 0.75,
            activationCount: 0,
            salience: 0.25,
            sourceType: "recorded",
            connections: [],
            connectionTypes: [],
          },
          pinned: false,
          supersededAt: null,
          archiveProtected: false,
        },
        confidence: Math.fround(0.85),
        supportMass: 2,
        conflictMass: 0,
        semanticType: "fact",
        volatility: 0,
      },
    },
    lastActivated: 10,
    activationVelocity: 0,
    status: null,
    timestamp: null,
    createdAtMetadata: null,
    completedAt: null,
    dueDate: null,
    description: null,
    completed: null,
  }
}

export function withGraph(
  entry: MaintenanceRecord,
  edit: (g: GraphRecord) => GraphRecord,
): MaintenanceRecord {
  const {
    evidence,
    evidence: {
      record,
      record: { row },
    },
  } = entry
  return {
    ...entry,
    evidence: { ...evidence, record: { ...record, row: { ...row, graph: edit(row.graph) } } },
  }
}

export function postWindow(...records: MaintenanceRecord[]): PostDiscoveryWindow {
  return { namespace: "ops", at: postClock, records, contradictions: [] }
}
