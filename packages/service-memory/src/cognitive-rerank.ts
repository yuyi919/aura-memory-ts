import { validId } from "./belief-input.ts"
import { beliefSignal } from "./belief-signal.ts"
import type { Hit, MemoryRecord, RerankEvidence, RerankPreview } from "./generated/memory.ts"
import { captureSignals, appendSignals } from "./rerank-signals.ts"
import { isVisible } from "./lexical.ts"
import { applyRerank, type RankSignal } from "./limited-rerank.ts"
import { dataFields, dataList, ownField } from "./list-input.ts"
import { decodeRerankEvidence, decodeRerankHits } from "./model.ts"

function readRecord(value: unknown) {
  const copy = dataFields(value)
  for (const key of ["tags", "validFrom", "validUntil", "pinned"]) {
    if (!Object.hasOwn(copy, key) && Object.hasOwn(Object.prototype, key))
      throw new TypeError("Inherited rerank metadata")
  }
  if (Object.hasOwn(copy, "tags")) copy.tags = dataList(copy.tags)
  return copy
}

function readBelief(value: unknown) {
  const row = dataFields(value)
  row.hypotheses = dataList(row.hypotheses).map((h) => {
    const hypothesis = dataFields(h)
    hypothesis.prototypeRecordIds = dataList(hypothesis.prototypeRecordIds)
    return hypothesis
  })
  return row
}

// @aura-source src/record.rs:L35-L65
// @aura-source src/record.rs:L286-L303
function prepare(input: RerankEvidence) {
  const copy = dataFields(input)
  copy.records = dataList(copy.records).map(readRecord)
  if (Object.hasOwn(copy, "beliefs")) copy.beliefs = dataList(copy.beliefs).map(readBelief)
  captureSignals(copy)
  const snapshot = decodeRerankEvidence(copy)
  const { namespace, at } = snapshot
  if (!validId(namespace)) throw new TypeError("Invalid rerank namespace")
  const records = new Map<string, MemoryRecord>()
  for (const record of snapshot.records) {
    if (!validId(record.id) || records.has(record.id) || !isVisible(record, snapshot))
      throw new TypeError("Invalid, duplicate or inactive rerank record")
    const tags = ownField(record, "tags")
    if (tags) Object.freeze(tags)
    records.set(record.id, Object.freeze(record))
  }
  const signals: RankSignal[] = []
  const beliefs = ownField(snapshot, "beliefs")
  if (beliefs !== undefined) signals.push(beliefSignal(namespace, at, records, beliefs))
  appendSignals(signals, snapshot, records)
  return { records, signals }
}

function sameVersion(a: MemoryRecord, b: MemoryRecord) {
  const left = ownField(a, "tags"),
    right = ownField(b, "tags")
  return (
    a.namespace === b.namespace &&
    a.content === b.content &&
    ownField(a, "pinned") === ownField(b, "pinned") &&
    ownField(a, "validFrom") === ownField(b, "validFrom") &&
    ownField(a, "validUntil") === ownField(b, "validUntil") &&
    (left === undefined
      ? right === undefined
      : left.length === right?.length && left.every((item, i) => item === right[i]))
  )
}

// @aura-source src/recall.rs:L1954-L1974
export function previewCognitiveRerank(
  evidence: RerankEvidence,
  hits: readonly Hit[],
  topK: number,
): RerankPreview {
  if (!Number.isInteger(topK) || topK < 1 || topK > 100)
    throw new RangeError("Invalid rerank limit")
  const { records, signals } = prepare(evidence)
  const decoded = decodeRerankHits(
    dataList(hits).map((value) => {
      const row = dataFields(value)
      row.record = readRecord(row.record)
      return row
    }),
  )
  const seen = new Set<string>()
  const page = decoded.map(({ record, score }) => {
    const current = records.get(record.id)
    if (!current || seen.has(record.id) || !sameVersion(record, current))
      throw new TypeError("Stale or duplicate rerank hit")
    if (score < 0 || !Number.isFinite(Math.fround(score)))
      throw new RangeError("Invalid rerank score")
    seen.add(record.id)
    return Object.freeze({ record: current, score })
  })
  return applyRerank(Object.freeze(page), topK, signals)
}
