import { Schema } from "effect"
import { validId } from "./belief-input.ts"
import { readDecayRows } from "./decay.ts"
import { isAlive } from "./dynamics.ts"
import { countNeighbors, type Neighbor } from "./epistemic-neighbors.ts"
import {
  EpistemicRecord,
  EpistemicWindow,
  type ContradictionEdge,
  type DecayRecord,
  type EpistemicReview,
  type EpistemicSignal,
} from "./generated/memory.ts"
import { idfLog } from "./idf-log.ts"
import { compareUtf8 } from "./lexical.ts"
import { dataFields, dataList, ownField } from "./list-input.ts"
import { hasText } from "./model.ts"
import { textOf } from "./semantic-words.ts"

const f32 = Math.fround
const decode = Schema.decodeUnknownSync(
  Schema.Struct({
    ...EpistemicWindow.fields,
    records: Schema.Array(Schema.Struct({ ...EpistemicRecord.fields, row: Schema.Unknown })),
  }),
  { onExcessProperty: "error" },
)

// @aura-source src/background_brain.rs:L744-L800
export function readEpistemicRows(input: unknown): EpistemicRecord[] {
  return decodeEpistemicRows(input).sort((a, b) =>
    compareUtf8(a.row.graph.record.id, b.row.graph.record.id),
  )
}

export function decodeEpistemicRows(
  input: unknown,
  check?: (row: DecayRecord) => void,
): EpistemicRecord[] {
  const fields = dataFields(input)
  fields.records = dataList(fields.records).map(dataFields)
  const { namespace, records } = decode(fields)
  if (!validId(namespace)) throw new TypeError("Invalid epistemic scope")
  const rows = readDecayRows(
    namespace,
    records.map((r) => r.row),
    check,
  )
  return rows.map((row, i) => {
    const entry = records[i]
    if (!entry || !validId(row.graph.record.id)) throw new TypeError("Invalid epistemic record")
    return {
      ...entry,
      row,
      semanticType: textOf(entry.semanticType),
      confidence: f32(entry.confidence),
      supportMass: entry.supportMass || 0,
      conflictMass: entry.conflictMass || 0,
      volatility: f32(entry.volatility),
    }
  })
}

// @aura-source src/background_brain.rs:L744-L800
function liveNeighbors(
  rows: readonly EpistemicRecord[],
  contradictions: readonly ContradictionEdge[],
) {
  const live = new Map<string, Neighbor & { links: Set<string>; types: Map<string, string> }>()
  for (const {
    row: { graph },
    semanticType,
  } of rows) {
    const { record, level, strength, connections, connectionTypes } = graph
    const { id } = record
    if (isAlive(strength)) {
      // @aura-issue UP-085 (docs/references/upstream-issues.md#up-085)
      const tags = [...new Set((ownField(record, "tags") ?? []).filter(hasText))]
      live.set(id, {
        id,
        level,
        tags,
        semanticType,
        links: new Set(connections.map((c) => c.id)),
        types: new Map(connectionTypes.map((c) => [c.id, c.kind])),
      })
    }
  }
  for (const { left, right } of contradictions) {
    const a = live.get(left),
      b = live.get(right)
    if (!a || !b) continue
    a.links.add(right)
    b.links.add(left)
    a.types.set(right, "contradiction")
    b.types.set(left, "contradiction")
  }
  return live
}

// @aura-source src/record.rs:L613-L616
function change(before: number, after: number, weight: number) {
  const scale = f32(Math.max(before, after, 1))
  return f32(f32(f32(Math.abs(before - after)) / scale) * f32(weight))
}

// @aura-source src/record.rs:L596-L620
// @aura-issue UP-087 (docs/references/upstream-issues.md#up-087)
function movement(row: EpistemicRecord, support: number, conflict: number) {
  const previous = f32(ownField(row, "previousConfidence") ?? row.confidence)
  const delta = Math.abs(f32(row.confidence - previous))
  const backed = f32(delta + change(row.supportMass, support, 0.2))
  const instant = Math.min(1, f32(backed + change(row.conflictMass, conflict, 0.8)))
  return f32(f32(f32(0.3) * instant) + f32(f32(0.7) * row.volatility))
}

// @aura-source src/record.rs:L622-L634
function health(confidence: number, support: number, conflict: number, volatility: number) {
  const pro = idfLog(f32(1 + f32(support)))
  const con = idfLog(f32(1 + f32(conflict)))
  const total = f32(pro + con)
  const ratio = total > 0 ? f32(pro / total) : 0.5
  return f32(f32(confidence * ratio) * f32(1 - f32(volatility * 0.5)))
}

// @aura-source src/background_brain.rs:L922-L951
// @aura-source src/maintenance_service.rs:L147-L156
export function reviewEpistemicSignals(input: EpistemicWindow): EpistemicReview {
  return reviewEpistemicRows(readEpistemicRows(input))
}

export function reviewEpistemicRows(
  all: readonly EpistemicRecord[],
  contradictions: readonly ContradictionEdge[] = [],
): EpistemicReview {
  const counts = countNeighbors(liveNeighbors(all, contradictions))
  const report = {
    updatedRecords: 0,
    volatileRecords: 0,
    totalSupportLinks: 0,
    totalConflictLinks: 0,
  }
  const records = all.map((row): EpistemicSignal => {
    const id = row.row.graph.record.id
    const next = counts.get(id)
    const { supportMass, conflictMass } = next ?? row
    const volatility = next ? movement(row, supportMass, conflictMass) : row.volatility
    if (next) {
      report.totalSupportLinks += supportMass
      report.totalConflictLinks += conflictMass
      if (
        row.supportMass !== supportMass ||
        row.conflictMass !== conflictMass ||
        Math.abs(f32(row.volatility - volatility)) > 2 ** -23
      )
        report.updatedRecords++
      if (volatility >= f32(0.05)) report.volatileRecords++
    }
    return {
      id,
      supportMass,
      conflictMass,
      volatility,
      health: health(row.confidence, supportMass, conflictMass, volatility),
    }
  })
  if (
    !Number.isSafeInteger(report.totalSupportLinks) ||
    !Number.isSafeInteger(report.totalConflictLinks)
  )
    throw new RangeError("Epistemic link count overflow")
  return { report, records }
}
