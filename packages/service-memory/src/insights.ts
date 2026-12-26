import { validId } from "./belief-input.ts"
import { lifecycleProtected, readDecayRows } from "./decay.ts"
import { isAlive, promotionBlock } from "./dynamics.ts"
import type { DecayRecord, Insight } from "./generated/memory.ts"
import { compareUtf8 } from "./lexical.ts"
import { dataList } from "./list-input.ts"
import { textOf } from "./semantic-words.ts"

// @aura-source src/insights.rs:L34-L65
export function insightFields(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new TypeError("Expected insight data")
  const prototype = Object.getPrototypeOf(value)
  if (prototype !== null && prototype !== Object.prototype)
    throw new TypeError("Expected plain insight data")
  const out: Record<string, unknown> = {}
  Object.setPrototypeOf(out, null)
  for (const key of Reflect.ownKeys(value)) {
    const item = Object.getOwnPropertyDescriptor(value, key)
    if (typeof key !== "string" || !item?.enumerable || !Object.hasOwn(item, "value"))
      throw new TypeError("Expected own insight data fields")
    out[key] = item.value
  }
  return out
}

// @aura-source src/record.rs:L35-L78
export function captureInsightRow(value: unknown) {
  const row = insightFields(value)
  const graph = insightFields(row.graph)
  const record = insightFields(graph.record)
  if (Object.hasOwn(record, "tags")) record.tags = dataList(record.tags)
  graph.connections = dataList(graph.connections).map(insightFields)
  graph.connectionTypes = dataList(graph.connectionTypes).map(insightFields)
  graph.record = record
  row.graph = graph
  return row
}

// @aura-source src/insights.rs:L34-L47
export function insight(
  phase: Insight["phase"],
  insightType: string,
  severity: Insight["severity"],
  recordIds: readonly string[],
  description: string,
  fields: Readonly<Record<string, string>>,
): Insight {
  const evidence = Object.entries(fields)
    .sort(([a], [b]) => compareUtf8(a, b))
    .map(([key, value]) => ({ key, value }))
  return { phase, insightType, severity, recordIds, description, evidence }
}

// @aura-source src/insights.rs:L60-L65
// @aura-source src/insights.rs:L94-L146
export function detectHealthInsights(
  namespace: string,
  input: readonly DecayRecord[],
): readonly Insight[] {
  if (!validId(textOf(namespace))) throw new TypeError("Invalid insight scope")
  return healthRows(readDecayRows(namespace, dataList(input).map(captureInsightRow)))
}

export function healthRows(rows: readonly DecayRecord[]): readonly Insight[] {
  const risk: string[] = [],
    candidates: string[] = []
  for (const row of rows) {
    const { graph } = row
    const {
      record: { id },
      strength,
    } = graph
    if (!validId(id)) throw new TypeError("Invalid insight ID")
    // @aura-issue UP-066 (docs/references/upstream-issues.md#up-066)
    if (isAlive(strength) && strength < Math.fround(0.15) && !lifecycleProtected(row)) risk.push(id)
    if (promotionBlock(graph) === null) candidates.push(id)
  }
  const result: Insight[] = []
  if (risk.length)
    result.push(
      insight(
        "RecordHealth",
        "decay_risks",
        "High",
        risk.sort(compareUtf8),
        risk.length + " records at risk of archival (strength < 0.15)",
        { count: String(risk.length) },
      ),
    )
  if (candidates.length)
    result.push(
      insight(
        "RecordHealth",
        "promotion_candidates",
        "Medium",
        candidates.sort(compareUtf8),
        candidates.length + " records eligible for promotion",
        { count: String(candidates.length) },
      ),
    )
  return result
}
