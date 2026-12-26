import { Schema } from "effect"
import { groupClaimRows } from "./claim-groups.ts"
import { decodeEpistemicRows } from "./epistemic.ts"
import {
  BeliefEvidenceRecord,
  BeliefRoundInput,
  type ContradictionEdge,
} from "./generated/memory.ts"
import { compareUtf8 } from "./lexical.ts"
import { dataFields, dataList } from "./list-input.ts"

const parse = Schema.decodeUnknownSync(
  Schema.Struct({
    ...BeliefRoundInput.fields,
    records: Schema.Array(
      Schema.Struct({ ...BeliefEvidenceRecord.fields, record: Schema.Unknown }),
    ),
  }),
  { onExcessProperty: "error" },
)

// @aura-source src/record.rs:L286-L303
// @aura-source src/belief.rs:L1363-L1405
export function readRound(input: BeliefRoundInput) {
  const copy = dataFields(input)
  copy.records = dataList(copy.records).map(dataFields)
  copy.contradictions = dataList(copy.contradictions).map(dataFields)
  const { records, namespace, at, contradictions } = parse(copy)
  const rows = decodeEpistemicRows({ namespace, records: records.map((x) => x.record) })
  const sources = new Map<string, BeliefEvidenceRecord>()
  for (const [i, record] of rows.entries()) {
    const item = records[i]
    if (!item || item.createdAt > at) throw new RangeError("Future or missing belief evidence")
    sources.set(record.row.graph.record.id, { record, createdAt: item.createdAt })
  }
  rows.sort((a, b) => compareUtf8(a.row.graph.record.id, b.row.graph.record.id))
  const claims = groupClaimRows(rows, at)
  const owner = new Map<string, string>()
  for (const g of claims) for (const id of g.recordIds) owner.set(id, g.key)
  // @aura-source src/belief.rs:L1641-L1664
  // @aura-issue UP-019 (docs/references/upstream-issues.md#up-019)
  const edges = new Map<string, ContradictionEdge[]>()
  for (const edge of contradictions) {
    const { left, right } = edge
    if (left === right || !sources.has(left) || !sources.has(right))
      throw new TypeError("Invalid contradiction endpoints")
    const group = owner.get(left)
    if (!group || group !== owner.get(right)) continue
    const list = edges.get(group) ?? []
    list.push(edge)
    edges.set(group, list)
  }
  return { namespace, at, claims, edges, sources }
}
