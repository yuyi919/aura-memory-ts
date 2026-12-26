// @aura-source src/graph.rs:L228-L241
// @aura-source src/graph.rs:L296-L323
import type { GraphRecord } from "./generated/memory.ts"
import { dataFields, dataList, ownField } from "./list-input.ts"
import { hasText } from "./model.ts"

// @aura-source src/record.rs:L35-L78
export function captureGraph(value: unknown) {
  const graph = dataFields(value)
  const record = dataFields(graph.record)
  if (Object.hasOwn(record, "tags")) record.tags = dataList(record.tags)
  graph.connections = dataList(graph.connections).map(dataFields)
  graph.connectionTypes = dataList(graph.connectionTypes).map(dataFields)
  graph.record = record
  return graph
}

function unit(value: number) {
  if (value < 0 || value > 1) throw new RangeError("expected a value in [0, 1]")
  return Math.fround(value)
}

function checkKeys(entries: readonly { readonly id: string }[]) {
  const keys = new Set<string>()
  for (const { id } of entries) {
    if (!hasText(id) || keys.has(id)) throw new RangeError("invalid or duplicate edge")
    keys.add(id)
  }
}

function validate(row: GraphRecord) {
  const { connections, connectionTypes, sourceType } = row
  const auraId = ownField(row, "auraId"),
    causedById = ownField(row, "causedById"),
    salience = ownField(row, "salience")
  if (
    (auraId !== undefined && !hasText(auraId)) ||
    (causedById !== undefined && !hasText(causedById)) ||
    /[\ud800-\udfff]/u.test(sourceType) ||
    connectionTypes.some(({ kind }) => /[\ud800-\udfff]/u.test(kind))
  )
    throw new RangeError("invalid graph metadata")
  // @aura-source src/record.rs:L109-L114
  if (salience !== undefined && !Number.isFinite(Math.fround(salience)))
    throw new RangeError("expected finite f32 salience")
  checkKeys(connections)
  checkKeys(connectionTypes)
  return {
    ...row,
    strength: unit(row.strength),
    activationCount: row.activationCount || 0,
    ...(salience === undefined ? {} : { salience: Math.fround(salience) }),
    connections: connections.map(({ id, weight }) => ({ id, weight: unit(weight) })),
  }
}

// @aura-source src/aura.rs:L1092-L1111
// Each caller decodes its own row shape before validating the batch invariants.
export function graphInput(namespace: string) {
  if (typeof namespace !== "string" || !hasText(namespace))
    throw new RangeError("invalid namespace")
  const rows = new Map<string, GraphRecord>()
  const aliases = new Map<string, string>()
  function add(raw: GraphRecord) {
    const row = validate(raw)
    const { id } = row.record
    if (row.record.namespace !== namespace || rows.has(id)) {
      throw new RangeError("mixed namespace or duplicate record")
    }
    const alias = ownField(row, "auraId")
    if (alias !== undefined && aliases.has(alias)) throw new RangeError("duplicate aura ID")
    rows.set(id, row)
    if (alias !== undefined) aliases.set(alias, id)
    return row
  }
  return { rows, aliases, add }
}
