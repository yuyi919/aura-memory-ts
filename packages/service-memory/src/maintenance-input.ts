import { Schema } from "effect"
import { readDiscovery } from "./discovery-input.ts"
import { MaintenanceRecord, PostDiscoveryWindow, type DecayRecord } from "./generated/memory.ts"
import { compareUtf8 } from "./lexical.ts"
import { dataFields, dataList, ownField } from "./list-input.ts"
import { requireSalience } from "./maintenance-archival.ts"
import { textOf } from "./semantic-words.ts"
import { timestampParts } from "./trust.ts"

const parse = Schema.decodeUnknownSync(
  Schema.Struct({
    ...PostDiscoveryWindow.fields,
    records: Schema.Array(Schema.Struct({ ...MaintenanceRecord.fields, evidence: Schema.Unknown })),
  }),
  { onExcessProperty: "error" },
)

// @aura-source src/record.rs:L35-L114
export function recordId(item: MaintenanceRecord) {
  return item.evidence.record.row.graph.record.id
}

export function withDecayRow(item: MaintenanceRecord, row: DecayRecord): MaintenanceRecord {
  const { evidence } = item
  return { ...item, evidence: { ...evidence, record: { ...evidence.record, row } } }
}

// @aura-source src/aura.rs:L6452-L6462
export function maintenanceTime(clock: string) {
  const instant = timestampParts(textOf(clock))
  if (!instant || instant.seconds < 0)
    throw new RangeError("Expected a maintenance time at or after the epoch")
  const at = instant.seconds + instant.nanos / 1e9
  if (Math.floor(at) !== instant.seconds) throw new RangeError("Ambiguous maintenance second")
  return at
}

// @aura-source src/maintenance_service.rs:L518-L532
export function readMaintenanceWindow(input: unknown): PostDiscoveryWindow {
  const fields = dataFields(input)
  fields.records = dataList(fields.records).map(dataFields)
  fields.contradictions = dataList(fields.contradictions).map(dataFields)
  if (Object.hasOwn(fields, "identityTags")) fields.identityTags = dataList(fields.identityTags)
  for (const key of ["rules", "completedRules"])
    if (Object.hasOwn(fields, key)) fields[key] = dataList(fields[key]).map(dataFields)
  const snapshot = parse(fields)
  const { namespace, records, contradictions } = snapshot
  const at = maintenanceTime(snapshot.at)
  const current = readDiscovery(
    { namespace, at, contradictions, records: records.map((x) => x.evidence) },
    requireSalience,
  )
  const entries = current.records.map((evidence, i): MaintenanceRecord => {
    const item = records[i]
    if (!item || item.lastActivated > at)
      throw new RangeError("Future or missing maintenance activity")
    const activationVelocity = Math.fround(item.activationVelocity)
    if (!Number.isFinite(activationVelocity)) throw new RangeError("Velocity must fit f32")
    for (const text of [
      item.status,
      item.timestamp,
      item.createdAtMetadata,
      item.completedAt,
      item.description,
      item.dueDate,
      item.completed,
    ])
      if (text !== null) textOf(text)
    return { ...item, evidence, activationVelocity }
  })
  for (const label of ownField(snapshot, "identityTags") ?? []) textOf(label)
  const ids = new Set(entries.map(recordId))
  for (const edge of contradictions)
    if (edge.left === edge.right || !ids.has(edge.left) || !ids.has(edge.right))
      throw new TypeError("Invalid maintenance contradiction")
  entries.sort((a, b) => compareUtf8(recordId(a), recordId(b)))
  return { ...snapshot, records: entries }
}
