import { Schema } from "effect"
import { validId } from "./belief-input.ts"
import { isAlive } from "./dynamics.ts"
import { ConnectionWindow, type GraphRecord, type IndirectConnection } from "./generated/memory.ts"
import { captureGraph, graphInput } from "./graph-input.ts"
import { compareUtf8 } from "./lexical.ts"
import { dataFields, dataList, ownField } from "./list-input.ts"
import { decodeGraphRecords } from "./model.ts"

const decode = Schema.decodeUnknownSync(
  Schema.Struct({ ...ConnectionWindow.fields, records: Schema.Unknown }),
  { onExcessProperty: "error" },
)

// @aura-source src/background_brain.rs:L1036-L1046
function prefix(text: string, budget: number) {
  let length = 0
  for (const scalar of text) {
    const code = scalar.codePointAt(0)
    if (code === undefined) break
    budget -= code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4
    if (budget < 0) break
    length += scalar.length
  }
  return text.slice(0, length)
}

// @aura-source src/background_brain.rs:L1055-L1080
// @aura-issue UP-094 (docs/references/upstream-issues.md#up-094)
function targets(row: GraphRecord, cache: Map<string, ReadonlySet<string>>) {
  const { id } = row.record
  const prior = cache.get(id)
  if (prior) return prior
  const ids = new Set(row.connections.map((edge) => edge.id).sort(compareUtf8))
  cache.set(id, ids)
  return ids
}

// @aura-source src/background_brain.rs:L1048-L1099
// @aura-source src/maintenance_service.rs:L559-L571
export function discoverCrossConnections(input: ConnectionWindow): readonly IndirectConnection[] {
  const config = decode(dataFields(input))
  const { namespace } = config
  if (!validId(namespace)) throw new TypeError("Invalid connection scope")
  const limit = ownField(config, "limit") ?? 3
  const { rows, add } = graphInput(namespace)
  for (const row of decodeGraphRecords(dataList(config.records).map(captureGraph))) {
    if (!validId(row.record.id)) throw new TypeError("Invalid connection record ID")
    add(row)
  }
  if (!limit) return []
  const origins = [...rows.values()]
    .filter((row) => row.connections.length && isAlive(row.strength))
    .sort((a, b) => compareUtf8(a.record.id, b.record.id))
    .slice(0, 10)
  const result: IndirectConnection[] = []
  const cache = new Map<string, ReadonlySet<string>>()
  for (const source of origins) {
    const sourceId = source.record.id
    const direct = targets(source, cache)
    for (const viaId of direct) {
      const via = rows.get(viaId)
      if (!via) continue
      const next = targets(via, cache)
      for (const targetId of next) {
        if (sourceId === targetId || direct.has(targetId)) continue
        const target = rows.get(targetId)
        if (!target) continue
        // @aura-issue UP-095 (docs/references/upstream-issues.md#up-095)
        const arrow = next.has(sourceId) ? " ← " : " → "
        const message =
          prefix(source.record.content, 50) +
          arrow +
          prefix(via.record.content, 30) +
          " → " +
          prefix(target.record.content, 50) +
          " (indirect connection)"
        result.push({ sourceId, viaId, targetId, message })
        if (result.length === limit) return result
      }
    }
  }
  return result
}
