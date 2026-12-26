import { routeStateOf } from "./dynamics.ts"
import { validId } from "./belief-input.ts"
import { beliefSignal } from "./belief-signal.ts"
import type {
  Hit,
  MemoryRecord,
  RecallQuery,
  RerankEvidence,
  RerankPreview,
} from "./generated/memory.ts"
import { captureSignals, appendSignals } from "./rerank-signals.ts"
import { isVisible } from "./lexical.ts"
import { applyRerank, type RankSignal } from "./limited-rerank.ts"
import { dataFields, dataList, ownField } from "./list-input.ts"
import { decodePairRecords, decodeRerankEvidence, decodeRerankHits } from "./model.ts"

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
function prepare(input: unknown) {
  const copy = dataFields(input)
  copy.records = dataList(copy.records).map(readRecord)
  if (Object.hasOwn(copy, "beliefs")) copy.beliefs = dataList(copy.beliefs).map(readBelief)
  if (Object.hasOwn(copy, "verdicts")) copy.verdicts = dataList(copy.verdicts).map(dataFields)
  captureSignals(copy)
  const snapshot = decodeRerankEvidence(copy)
  const { namespace, at } = snapshot
  if (!validId(namespace)) throw new TypeError("Invalid rerank namespace")
  const records = new Map<string, MemoryRecord>()
  const scars = new Set<string>()
  for (const record of snapshot.records) {
    if (!validId(record.id) || records.has(record.id) || !isVisible(record, snapshot))
      throw new TypeError("Invalid, duplicate or inactive rerank record")
    const tags = ownField(record, "tags")
    if (tags) Object.freeze(tags)
    // @aura-source src/record.rs:L382-L406
    if (tags && routeStateOf(tags) === "Refuted") scars.add(record.id)
    records.set(record.id, Object.freeze(record))
  }
  const signals: RankSignal[] = []
  const beliefs = ownField(snapshot, "beliefs")
  const verdicts = ownField(snapshot, "verdicts")
  if (verdicts !== undefined && beliefs === undefined)
    throw new TypeError("Rerank verdicts require beliefs")
  const membership =
    beliefs === undefined
      ? undefined
      : beliefSignal(namespace, at, records, beliefs, scars, verdicts)
  if (membership) signals.push(membership)
  appendSignals(signals, snapshot, {
    active: records,
    isRefuted: (id) => scars.has(id) || membership?.rejectedMembers.has(id) === true,
    blockedBelief: (id) => id !== null && membership?.rejectedBeliefs.has(id) === true,
  })
  return { namespace, at, records, signals, excluded: membership?.excluded }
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

// @aura-source src/recall_service.rs:L179-L199
export function compileRerank(options?: { readonly rerank?: RerankEvidence }) {
  if (!options || !("rerank" in options)) return
  const descriptor = Object.getOwnPropertyDescriptor(options, "rerank")
  if (!descriptor || !Object.hasOwn(descriptor, "value"))
    throw new TypeError("Expected own rerank snapshot")
  const prepared = prepare(descriptor.value)
  if (prepared.signals.length) return prepared
}

// @aura-source src/record.rs:L35-L65
// @aura-source src/record.rs:L286-L303
export function captureRerankRead(
  source: readonly MemoryRecord[],
  query: RecallQuery,
  policy: ReturnType<typeof prepare>,
) {
  if (
    !Number.isFinite(query.at) ||
    query.at < policy.at ||
    !Number.isInteger(query.limit) ||
    query.limit < 1 ||
    query.limit > 100
  )
    throw new RangeError("Invalid rerank request")
  const rows = decodePairRecords(dataList(source).map(readRecord))
  const seen = new Set<string>()
  for (const row of rows) {
    if (!isVisible(row, query)) continue
    const current = policy.records.get(row.id)
    if (!current || seen.has(row.id) || !sameVersion(row, current))
      throw new TypeError("Stale rerank snapshot")
    seen.add(row.id)
  }
  if (seen.size !== policy.records.size) throw new TypeError("Incomplete rerank snapshot")
  return rows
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
