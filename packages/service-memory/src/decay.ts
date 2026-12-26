// @aura-source src/maintenance_service.rs:L97-L145
import { isAlive, routeStateOf, routeStrength } from "./dynamics.ts"
import type { DecayPreview, DecayRecord, GraphRecord } from "./generated/memory.ts"
import { graphInput } from "./graph-input.ts"
import { decodeDecayRecords } from "./model.ts"

const f32 = Math.fround

// @aura-source src/record.rs:L41-L64
// @aura-source src/record.rs:L408-L431
// @aura-source src/maintenance_service.rs:L102-L118
// archiveProtected is the host's tag-policy decision. It cannot override any
// of the mandatory protections. A closed interval counts even in the future.
function decayRecord(row: DecayRecord): DecayRecord | null {
  const { graph, pinned, supersededAt, archiveProtected } = row
  const state = routeStateOf(graph.record.tags ?? [])
  const { level } = graph
  const strength = routeStrength({ level, pinned, strength: graph.strength }, state)
  if (
    !isAlive(strength) &&
    !pinned &&
    level !== 4 &&
    state !== "Refuted" &&
    graph.record.validUntil === undefined &&
    supersededAt === null &&
    !archiveProtected
  )
    return null
  return { ...row, graph: { ...graph, strength } }
}

// @aura-source src/maintenance_service.rs:L120-L139
function decayEdges(graph: GraphRecord, archived: ReadonlySet<string>): GraphRecord {
  const weak = new Set<string>()
  const connections = []
  for (const { id, weight } of graph.connections) {
    if (weight < f32(0.05) || archived.has(id)) weak.add(id)
    else connections.push({ id, weight: f32(weight * f32(0.99)) })
  }
  // Only labels of removed weights disappear. Unpaired labels and causal
  // parents are not cleaned up by this stage of maintenance.
  const connectionTypes = graph.connectionTypes.filter(({ id }) => !weak.has(id))
  return { ...graph, connections, connectionTypes }
}

// @aura-source src/background_brain.rs:L88-L98
// @aura-source src/background_brain.rs:L177-L183
/** Preview one decay stage over an authorized namespace, without writing a journal or promoting. */
export function previewMemoryDecay(
  namespace: string,
  input: readonly DecayRecord[],
  enabled = true,
): DecayPreview {
  if (typeof enabled !== "boolean") throw new RangeError("invalid decay setting")
  const { add } = graphInput(namespace)
  const rows = decodeDecayRecords(input).map((row) => {
    // @aura-issue UP-004 (docs/references/upstream-issues.md#up-004)
    const { pinned } = row.graph.record
    if (pinned !== undefined && row.pinned !== pinned)
      throw new RangeError("Inconsistent pin in maintenance input")
    return { ...row, graph: add(row.graph) }
  })
  if (!enabled) return { decayed: 0, archived: 0, archivedIds: [], records: rows }

  const archived = new Set<string>()
  const survivors: DecayRecord[] = []
  for (const row of rows) {
    const next = decayRecord(row)
    if (next) survivors.push(next)
    else archived.add(row.graph.record.id)
  }
  return {
    decayed: rows.length,
    archived: archived.size,
    archivedIds: [...archived],
    records: survivors.map((row) => ({ ...row, graph: decayEdges(row.graph, archived) })),
  }
}
