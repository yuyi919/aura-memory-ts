import { validId } from "./belief-input.ts"
import type {
  MaintenanceMetrics,
  MaintenanceTrendSnapshot,
  MaintenanceTrendSummary,
} from "./generated/memory.ts"

// @aura-source src/background_brain.rs:L383-L414
export function finiteF32(value: number) {
  const rounded = Math.fround(value)
  if (!Number.isFinite(rounded)) throw new RangeError("Maintenance value exceeds f32")
  return rounded
}

export function count(value: number) {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new RangeError("Maintenance count out of range")
  return value === 0 ? 0 : value
}

function fraction(n: number, d: number) {
  return d === 0 ? 0 : finiteF32(finiteF32(count(n)) / finiteF32(count(d)))
}

// @aura-source src/aura.rs:L6561-L6584
// @aura-source src/maintenance_service.rs:L685-L729
function trendSnapshot(m: MaintenanceMetrics, previous?: number): MaintenanceTrendSnapshot {
  if (!validId(m.timestamp) || !validId(m.dominantPhase))
    throw new TypeError("Invalid maintenance timestamp or phase")
  const causalTotal = m.stableCauses + m.rejectedCauses
  const policyTotal = m.stableHints + m.suppressedHints + m.rejectedHints
  return {
    timestamp: m.timestamp,
    dominantPhase: m.dominantPhase,
    totalRecords: count(m.totalRecords),
    recordsArchived: count(m.recordsArchived),
    insightsFound: count(m.insightsFound),
    volatileRecords: count(m.volatileRecords),
    beliefChurn: finiteF32(m.beliefChurn),
    causalRejectionRate: fraction(m.rejectedCauses, causalTotal),
    policySuppressionRate: fraction(m.suppressedHints, policyTotal),
    feedbackBeliefsTouched: count(m.feedbackBeliefsTouched),
    feedbackNetConfidenceDelta: finiteF32(m.feedbackNetConfidenceDelta),
    feedbackNetVolatilityDelta: finiteF32(m.feedbackNetVolatilityDelta),
    correctionEvents: Math.max(0, m.cumulativeCorrections - (previous ?? m.cumulativeCorrections)),
    cumulativeCorrections: count(m.cumulativeCorrections),
    cycleTimeMs: m.cycleTimeMs,
  }
}

// @aura-source src/maintenance_service.rs:L72-L72
// @aura-source src/maintenance_service.rs:L731-L740
export function appendTrend(history: MaintenanceTrendSnapshot[], metrics: MaintenanceMetrics) {
  const snapshot = trendSnapshot(metrics, history.at(-1)?.cumulativeCorrections)
  history.push(snapshot)
  if (history.length > 32) history.shift()
}

// @aura-source src/maintenance_service.rs:L742-L772
export function summarizeTrends(
  recent: readonly MaintenanceTrendSnapshot[],
): MaintenanceTrendSummary {
  const n = recent.length
  // Rust Iterator::sum starts at -0 for floating-point values.
  let churn = -0,
    rejection = -0,
    suppression = -0,
    duration = -0,
    corrections = 0
  for (const s of recent) {
    churn = finiteF32(churn + s.beliefChurn)
    rejection = finiteF32(rejection + s.causalRejectionRate)
    suppression = finiteF32(suppression + s.policySuppressionRate)
    duration += s.cycleTimeMs
    corrections = count(corrections + s.correctionEvents)
  }
  if (!Number.isFinite(duration)) throw new RangeError("Maintenance duration exceeds f64")
  return {
    snapshotCount: n,
    recent,
    avgBeliefChurn: n ? finiteF32(churn / n) : 0,
    avgCausalRejectionRate: n ? finiteF32(rejection / n) : 0,
    avgPolicySuppressionRate: n ? finiteF32(suppression / n) : 0,
    avgCycleTimeMs: n ? duration / n : 0,
    avgCorrectionEvents: fraction(corrections, n),
    totalCorrectionsInWindow: corrections,
    latestDominantPhase: recent.at(-1)?.dominantPhase ?? "",
  }
}
