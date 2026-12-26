import { validId } from "./belief-input.ts"
import type { LearningWindow, LearningGap } from "./generated/memory.ts"
import { compareUtf8 } from "./lexical.ts"
import { dataFields, dataList, ownField } from "./list-input.ts"
import { decodeLearningWindow } from "./model.ts"
import { tanimoto } from "./sdr.ts"

type Header = {
  id: string
  dna: string
  text: string
  timestamp: number
  nextId: string | null
  bits: Uint16Array
}
const chain = 1
const group = 2
const near = 4

// @aura-source src/storage.rs:L241-L254
// @aura-source src/record.rs:L286-L303
function capture(input: LearningWindow) {
  const data = dataFields(input)
  data.headers = dataList(data.headers).map((item) => {
    const row = dataFields(item)
    const record = dataFields(row.record)
    if (Object.hasOwn(record, "tags")) record.tags = dataList(record.tags)
    row.record = record
    row.sdrIndices = dataList(row.sdrIndices)
    return row
  })
  const fields = decodeLearningWindow(data)
  const { namespace, at, headers } = fields
  if (!validId(namespace)) throw new TypeError("Invalid learning namespace")
  const ids = new Set<string>()
  const rows: Header[] = []
  for (const { record, dna, timestamp, nextId, sdrIndices } of headers) {
    const { id, content } = record
    if (
      record.namespace !== namespace ||
      !validId(id) ||
      ids.has(id) ||
      !validId(dna) ||
      (nextId !== null && !validId(nextId))
    )
      throw new TypeError("Invalid learning header")
    ids.add(id)
    let previous = -1
    for (const bit of sdrIndices) {
      if (bit <= previous) throw new TypeError("Expected strictly increasing learning SDR")
      previous = bit
    }
    const start = ownField(record, "validFrom"),
      end = ownField(record, "validUntil")
    if (timestamp > at || (start !== undefined && start > at) || (end !== undefined && end <= at))
      continue
    rows.push({ id, dna, timestamp, nextId, bits: Uint16Array.from(sdrIndices), text: content })
  }
  rows.sort((a, b) => a.timestamp - b.timestamp || compareUtf8(a.id, b.id))
  return { fields, rows }
}

// @aura-source src/learner.rs:L560-L589
// @aura-issue UP-129 (docs/references/upstream-issues.md#up-129)
function index(rows: readonly Header[]) {
  const positions = new Map(rows.map((row, i) => [row.id, i]))
  const links = new Map<number, Set<number>>()
  const layers = new Map<string, number[]>()
  for (const [i, { dna, nextId }] of rows.entries()) {
    const siblings = layers.get(dna) ?? []
    if (siblings.length <= 100) siblings.push(i)
    layers.set(dna, siblings)
    if (nextId === null) continue
    const next = positions.get(nextId)
    if (next === undefined || next === i) continue
    const start = Math.min(i, next)
    const ends = links.get(start) ?? new Set<number>()
    ends.add(Math.max(i, next))
    links.set(start, ends)
  }
  return { links, layers }
}

// @aura-source src/learner.rs:L249-L264
// @aura-source src/learner.rs:L624-L666
// @aura-issue UP-128 (docs/references/upstream-issues.md#up-128)
function detect(
  a: Header,
  b: Header,
  mask: number,
  minimum: number,
  threshold: number,
): LearningGap | null {
  const temporal = (mask & chain) !== 0,
    dnaLayer = (mask & group) !== 0,
    timeWindow = (mask & near) !== 0
  const support = Number(temporal) + Number(dnaLayer) + Number(timeWindow)
  if (support < minimum || !a.bits.length || !b.bits.length) return null
  const similarity = tanimoto(a.bits, b.bits)
  if (similarity >= threshold) return null
  const first = compareUtf8(a.id, b.id) < 0
  return Object.freeze({
    leftId: first ? a.id : b.id,
    rightId: first ? b.id : a.id,
    temporal,
    dnaLayer,
    timeWindow,
    support,
    tanimoto: similarity,
  })
}

function bySupport(a: LearningGap, b: LearningGap) {
  return (
    b.support - a.support || compareUtf8(a.leftId, b.leftId) || compareUtf8(a.rightId, b.rightId)
  )
}

// @aura-source src/learner.rs:L80-L94
// @aura-source src/learner.rs:L591-L617
// @aura-source src/learner.rs:L658-L666
// @aura-source src/learner.rs:L691-L693
// @aura-issue UP-126 (docs/references/upstream-issues.md#up-126)
export function learningGaps(input: LearningWindow) {
  const { fields, rows } = capture(input)
  const { links, layers } = index(rows)
  const threshold = Math.fround(ownField(fields, "maxSdrTanimotoForGap") ?? 0.15)
  const minimum = ownField(fields, "minCooccurrence") ?? 2
  const seconds = ownField(fields, "temporalWindowSecs") ?? 300
  let cooccurrencePairs = 0,
    gapsFound = 0
  const inspected: LearningGap[] = []
  for (const [i, header] of rows.entries()) {
    const signals = new Map<number, number>()
    for (const j of links.get(i) ?? []) signals.set(j, chain)
    const siblings = layers.get(header.dna)
    if (siblings && siblings.length <= 100) {
      for (const j of siblings) if (j > i) signals.set(j, (signals.get(j) ?? 0) | group)
    }
    for (let j = i + 1; j <= i + 50 && j < rows.length; j++) {
      const target = rows[j]
      if (!target || target.timestamp - header.timestamp > seconds) break
      signals.set(j, (signals.get(j) ?? 0) | near)
    }
    cooccurrencePairs += signals.size
    for (const [j, mask] of signals) {
      const peer = rows[j]
      if (!peer) throw new Error("Missing learning header")
      const gap = detect(header, peer, mask, minimum, threshold)
      if (!gap) continue
      gapsFound++
      inspected.push(gap)
      if (inspected.length === 1000) inspected.sort(bySupport).length = 500
    }
  }
  return {
    fields,
    rows,
    cooccurrencePairs,
    gapsFound,
    inspected: inspected.sort(bySupport).slice(0, 500),
  }
}
