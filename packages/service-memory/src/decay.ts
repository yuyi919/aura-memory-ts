// @aura-source src/maintenance_service.rs:L97-L145
import { isAlive, routeStateOf, routeStrength } from "./dynamics.ts"
import type { DecayPreview, DecayRecord, GraphRecord } from "./generated/memory.ts"
import { graphInput } from "./graph-input.ts"
import { dataFields, dataList, ownField } from "./list-input.ts"
import { decodeDecayRecords } from "./model.ts"

const f32 = Math.fround

// @aura-source src/guards.rs:L131-L144
export function lifecycleProtected(
  row: DecayRecord,
  state = routeStateOf(ownField(row.graph.record, "tags") ?? []),
) {
  return (
    row.pinned ||
    row.graph.level === 4 ||
    state === "Refuted" ||
    ownField(row.graph.record, "validUntil") !== undefined ||
    row.supersededAt !== null ||
    row.archiveProtected
  )
}

// @aura-source src/record.rs:L41-L65
// @aura-source src/record.rs:L408-L431
// @aura-source src/maintenance_service.rs:L102-L118
// archiveProtected is the host's tag-policy decision. It cannot override any
// of the mandatory protections. A closed interval counts even in the future.
function decayRecord(row: DecayRecord): DecayRecord | null {
  const { graph, pinned } = row
  const state = routeStateOf(ownField(graph.record, "tags") ?? [])
  const { level } = graph
  const strength = routeStrength({ level, pinned, strength: graph.strength }, state)
  if (!isAlive(strength) && !lifecycleProtected(row, state)) return null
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

// @aura-source src/record.rs:L35-L78
function captureDecayRow(value: unknown) {
  const row = dataFields(value)
  const graph = dataFields(row.graph)
  const record = dataFields(graph.record)
  if (Object.hasOwn(record, "tags")) record.tags = dataList(record.tags)
  graph.connections = dataList(graph.connections).map(dataFields)
  graph.connectionTypes = dataList(graph.connectionTypes).map(dataFields)
  graph.record = record
  row.graph = graph
  return row
}

// @aura-source src/maintenance_service.rs:L97-L118
export function readDecayRows(
  namespace: string,
  input: unknown,
  check?: (row: DecayRecord) => void,
) {
  const { add } = graphInput(namespace)
  return decodeDecayRecords(dataList(input).map(captureDecayRow)).map((row) => {
    // @aura-issue UP-004 (docs/references/upstream-issues.md#up-004)
    const pinned = ownField(row.graph.record, "pinned")
    if (pinned !== undefined && row.pinned !== pinned)
      throw new RangeError("Inconsistent pin in maintenance input")
    check?.(row)
    return { ...row, graph: add(row.graph) }
  })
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
  return decayRows(readDecayRows(namespace, input), enabled)
}

// @aura-source src/maintenance_service.rs:L97-L145
export function decayRows(
  rows: readonly DecayRecord[],
  enabled: boolean,
  permanent?: ReadonlySet<string>,
): DecayPreview {
  if (!enabled) return { decayed: 0, archived: 0, archivedIds: [], records: rows }

  const archived = new Set<string>()
  const survivors: DecayRecord[] = []
  for (const row of rows) {
    // @aura-issue UP-088 (docs/references/upstream-issues.md#up-088)
    const next = permanent?.has(row.graph.record.id) ? row : decayRecord(row)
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
