import { topHits } from "./bm25.ts"
import { boundedOrder } from "./bounded-order.ts"
import type { Hit, RerankPreview, RerankReport } from "./generated/memory.ts"

const f = Math.fround
export type RankSignal = {
  readonly layer: RerankReport["layer"]
  readonly cap: number
  readonly factors: ReadonlyMap<string, number>
}

// @aura-source src/recall.rs:L1910-L1945
// @aura-source src/recall.rs:L2352-L2387
// @aura-source src/recall.rs:L2592-L2627
// @aura-source src/recall.rs:L2846-L2881
function skipped(layer: RerankReport["layer"], skipReason: string): RerankReport {
  return Object.freeze({
    layer,
    skipReason,
    wasApplied: false,
    recordsMoved: 0,
    maxUpShift: 0,
    maxDownShift: 0,
    averageMultiplier: 1,
    coverage: 0,
    topKOverlap: 1,
  })
}

// @aura-source src/recall.rs:L1989-L2016
function adjust(value: number, multiplier: number, cap: number) {
  const score = f(value)
  const change = f(score * cap)
  const raw = f(score * multiplier)
  const min = f(score - change),
    max = f(score + change)
  const result = raw < min ? min : raw > max ? max : raw
  if (!Number.isFinite(result)) throw new RangeError("Rerank score overflow")
  return result
}

// @aura-source src/recall.rs:L1958-L2113
// @aura-source src/recall.rs:L2420-L2558
// @aura-source src/recall.rs:L2675-L2811
// @aura-source src/recall.rs:L2922-L3055
function applySignal(hits: readonly Hit[], topK: number, signal: RankSignal) {
  const { layer, factors } = signal
  const n = hits.length
  if (n < 4) return { hits, report: skipped(layer, "too few results") }
  if (topK > 20) return { hits, report: skipped(layer, "top_k exceeds limit") }
  const count = hits.reduce((sum, { record }) => sum + Number(factors.has(record.id)), 0)
  if (!count) return { hits, report: skipped(layer, "no " + layer + " coverage") }

  const cap = f(signal.cap)
  let sum = 0
  const positions = new Map<string, number>()
  const updated = hits.map(({ record, score }, i) => {
    const multiplier = f(factors.get(record.id) ?? 1)
    sum = f(sum + multiplier)
    positions.set(record.id, i)
    return Object.freeze({ record, score: adjust(score, multiplier, cap) })
  })
  const desired = topHits([...updated], n).map(({ record }) => {
    const index = positions.get(record.id)
    if (index === undefined) throw new Error("Missing ranked record")
    return index
  })
  let recordsMoved = 0,
    maxUpShift = 0,
    maxDownShift = 0,
    overlap = 0
  const effective = Math.min(topK, n)
  const result = boundedOrder(desired).map((original, rank) => {
    const hit = updated[original]
    if (!hit) throw new Error("Missing adjusted result")
    if (original !== rank) recordsMoved++
    maxUpShift = Math.max(maxUpShift, original - rank)
    maxDownShift = Math.max(maxDownShift, rank - original)
    if (original < effective && rank < effective) overlap++
    return hit
  })
  const report = Object.freeze({
    layer,
    wasApplied: true,
    skipReason: "",
    recordsMoved,
    maxUpShift,
    maxDownShift,
    averageMultiplier: f(sum / f(n)),
    coverage: f(f(count) / f(n)),
    topKOverlap: f(overlap / effective),
  })
  return { hits: Object.freeze(result), report }
}

// @aura-source src/recall_service.rs:L179-L199
export function applyRerank(
  hits: readonly Hit[],
  topK: number,
  signals: readonly RankSignal[],
): RerankPreview {
  let page = hits
  const reports = signals.map((signal) => {
    const next = applySignal(page, topK, signal)
    page = next.hits
    return next.report
  })
  return Object.freeze({ hits: page, reports: Object.freeze(reports) })
}
