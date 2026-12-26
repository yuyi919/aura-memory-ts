import { Schema } from "effect"
import { decodeEpistemicRows } from "./epistemic.ts"
import {
  DiscoveryInput,
  DiscoveryRecord,
  type CausalLinks,
  type DecayRecord,
  type CausalRecord,
  type PolicyOrigin,
} from "./generated/memory.ts"
import { dataFields, dataList, ownField } from "./list-input.ts"
import { textOf } from "./semantic-words.ts"

const parse = Schema.decodeUnknownSync(
  Schema.Struct({
    ...DiscoveryInput.fields,
    records: Schema.Array(Schema.Struct({ ...DiscoveryRecord.fields, record: Schema.Unknown })),
  }),
  { onExcessProperty: "error" },
)

// @aura-source src/maintenance_service.rs:L314-L364
export function readDiscovery(input: unknown, check?: (row: DecayRecord) => void) {
  const fields = dataFields(input)
  fields.records = dataList(fields.records).map(dataFields)
  fields.contradictions = dataList(fields.contradictions).map(dataFields)
  captureCorrections(fields)
  return decodeDiscovery(fields, check)
}

export function captureCorrections(fields: Record<string, unknown>) {
  for (const key of ["retractions", "invalidations"]) {
    if (Object.hasOwn(fields, key))
      fields[key] = dataList(fields[key]).map((item) => {
        const value = dataFields(item)
        value.target = dataFields(value.target)
        return value
      })
  }
}

function decodeDiscovery(fields: Record<string, unknown>, check?: (row: DecayRecord) => void) {
  const snapshot = parse(fields)
  const { records, namespace, at } = snapshot
  const rows = decodeEpistemicRows(
    { namespace, records: records.map((item) => item.record) },
    check,
  )
  return {
    ...snapshot,
    records: rows.map((record, i): DiscoveryRecord => {
      const row = records[i]
      if (!row || row.createdAt > at) throw new RangeError("Future or missing discovery evidence")
      for (const key of ["claimCertainty", "metadataOutcome"] as const) {
        const value = ownField(row, key)
        if (value !== undefined) textOf(value)
      }
      return { ...row, record }
    }),
  }
}

// @aura-source src/aura.rs:L6452-L6476
// @aura-source src/record.rs:L286-L303
export function visibleEvidence(item: DiscoveryRecord, at: number) {
  const { record } = item.record.row.graph
  const from = ownField(record, "validFrom"),
    until = ownField(record, "validUntil")
  return (from === undefined || from <= at) && (until === undefined || at < until)
}

// @aura-source src/causal.rs:L805-L835
export function discoverySources({ records: rows, namespace, at }: DiscoveryInput) {
  const visible = rows.filter((row) => visibleEvidence(row, at))
  const ids = new Set(visible.map((item) => item.record.row.graph.record.id))
  const records: CausalRecord[] = [],
    links: CausalLinks[] = [],
    origins: PolicyOrigin[] = []
  for (const item of visible) {
    const {
      createdAt,
      record: {
        confidence,
        semanticType,
        row: { graph },
      },
    } = item
    const { sourceType, strength, record } = graph
    const { id, content } = record
    const metadataOutcome = ownField(item, "metadataOutcome")
    const claimCertainty = ownField(item, "claimCertainty")
    const relayedByModel = ownField(item, "relayedByModel")
    const causedById = ownField(graph, "causedById")
    records.push({
      namespace,
      id,
      content,
      createdAt,
      strength,
      semanticType,
      tags: ownField(record, "tags") ?? [],
      ...(metadataOutcome === undefined ? {} : { metadataOutcome }),
    })
    // @aura-issue UP-091 (docs/references/upstream-issues.md#up-091)
    links.push({
      namespace,
      recordId: id,
      ...(causedById !== undefined && ids.has(causedById) ? { causedById } : {}),
      connections: graph.connections.filter((c) => ids.has(c.id)),
      connectionTypes: graph.connectionTypes.filter((c) => ids.has(c.id)),
    })
    origins.push({
      namespace,
      id,
      sourceType,
      confidence,
      ...(claimCertainty === undefined ? {} : { claimCertainty }),
      ...(relayedByModel === undefined ? {} : { relayedByModel }),
    })
  }
  return { window: { namespace, records, links }, origins }
}
