import { Schema } from "effect"
import { validId } from "./belief-input.ts"
import { readDecayRows } from "./decay.ts"
import { InsightWindow, InsightRecord } from "./generated/memory.ts"
import { captureInsightRow, insightFields } from "./insights.ts"
import { compareUtf8 } from "./lexical.ts"
import { dataList } from "./list-input.ts"
import { hasText } from "./model.ts"
import { textOf } from "./semantic-words.ts"

// @aura-source src/record.rs:L35-L114
const decode = Schema.decodeUnknownSync(
  Schema.Struct({
    ...InsightWindow.fields,
    records: Schema.Array(Schema.Struct({ ...InsightRecord.fields, row: Schema.Unknown })),
  }),
  { onExcessProperty: "error" },
)

// @aura-source src/insights.rs:L51-L89
// @aura-source src/aura.rs:L5691-L5699
// @aura-issue UP-068 (docs/references/upstream-issues.md#up-068)
export function readInsightWindow(input: InsightWindow) {
  const fields = insightFields(input)
  fields.records = dataList(fields.records).map((item) => {
    const entry = insightFields(item)
    entry.row = captureInsightRow(entry.row)
    return entry
  })
  const { namespace, at, records } = decode(fields)
  if (!validId(namespace)) throw new TypeError("Invalid insight scope")
  const rows = readDecayRows(
    namespace,
    records.map((item) => item.row),
  )
  const ids = new Set(rows.map((row) => row.graph.record.id))
  const nodes = rows.map((row, i) => {
    const item = records[i]
    if (!item || item.lastActivated > at) throw new RangeError("Invalid insight time")
    const { record, connections, connectionTypes } = row.graph
    const id = record.id
    if (!validId(id)) throw new TypeError("Invalid insight ID")
    const activationVelocity = Math.fround(item.activationVelocity)
    if (!Number.isFinite(activationVelocity)) throw new RangeError("Invalid insight velocity")
    const types = new Map(connectionTypes.map(({ id, kind }) => [id, kind]))
    const edges = new Map<string, number>()
    for (const edge of connections)
      if (edge.id !== id && ids.has(edge.id)) edges.set(edge.id, edge.weight)
    // @aura-source src/record.rs:L636-L642
    const days = (at - item.lastActivated) / 86400
    // @aura-issue UP-067 (docs/references/upstream-issues.md#up-067)
    const tags = [...new Set((record.tags ?? []).filter(hasText))]
    return {
      id,
      row,
      days,
      tags,
      activationVelocity,
      semanticType: textOf(item.semanticType),
      edges,
      types,
    }
  })
  return nodes.sort((a, b) => compareUtf8(a.id, b.id))
}
export type InsightNodes = Readonly<ReturnType<typeof readInsightWindow>>
