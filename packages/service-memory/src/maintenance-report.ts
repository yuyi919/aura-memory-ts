import { inspectBeliefs } from "./belief-inspection.ts"
import { visibleEvidence } from "./discovery-input.ts"
import type { DiscoveryRound } from "./discovery-round.ts"
import type {
  MaintenanceCycle,
  MaintenanceDiscovery,
  MaintenanceInitial,
  MaintenanceMetrics,
  MaintenanceRecord,
  MaintenanceReport,
  PostDiscoveryPreview,
} from "./generated/memory.ts"
import { compareUtf8 } from "./lexical.ts"
import { ownField } from "./list-input.ts"
import { summarizeMaintenanceHistory } from "./maintenance-history.ts"
import { buildMaintenanceReflection } from "./maintenance-reflection.ts"
import { hasText } from "./model.ts"
import { maintenanceSchedule } from "./post-discovery.ts"

// @aura-source src/epistemic_runtime.rs:L287-L369
function inspectCurrent(round: DiscoveryRound, visible: readonly MaintenanceRecord[]) {
  const { namespace, beliefs, claims } = round.belief
  const feedback = new Map(round.feedback.beliefs.map((item) => [item.beliefId, item]))
  return inspectBeliefs({
    namespace,
    limit: 4,
    beliefs: beliefs.map(({ beliefId, state, stability, conflictMass }, i) => {
      const claim = claims[i],
        updated = feedback.get(beliefId)
      if (!claim || !updated) throw new Error("Missing current belief evidence")
      return {
        namespace,
        beliefId,
        state,
        stability,
        conflictMass,
        key: claim.key,
        recordIds: claim.recordIds,
        volatility: updated.volatility,
      }
    }),
    records: visible.map(
      ({
        evidence: {
          record: {
            row: {
              graph: { record },
            },
          },
        },
      }) => ({
        namespace,
        id: record.id,
        tags: [...new Set((ownField(record, "tags") ?? []).filter(hasText))],
      }),
    ),
  })
}

// @aura-source src/background_brain.rs:L625-L655
// @aura-source src/maintenance_service.rs:L621-L654
// @aura-source src/aura.rs:L6561-L6636
// @aura-source src/maintenance_service.rs:L685-L740
export function summarizeCycle(
  totalRecords: number,
  { lifecycle, insights, current: window }: MaintenanceInitial,
  discovery: MaintenanceDiscovery,
  post: PostDiscoveryPreview,
  round: DiscoveryRound,
  history: readonly MaintenanceCycle[],
): MaintenanceReport {
  const { namespace, at } = window
  const { causal, belief, policy, feedback } = discovery
  const visible = post.records.filter((row) => visibleEvidence(row.evidence, round.belief.at))
  const inspection = inspectCurrent(round, visible)
  const metrics: MaintenanceMetrics = {
    timestamp: at,
    dominantPhase: "unmeasured",
    cycleTimeMs: 0,
    totalRecords,
    recordsArchived: post.archived,
    insightsFound: insights?.insights.length ?? 0,
    volatileRecords: lifecycle.epistemic.volatileRecords,
    beliefChurn: belief.churnRate,
    stableCauses: causal.stable,
    rejectedCauses: causal.rejected,
    stableHints: policy.stable,
    suppressedHints: policy.suppressed,
    rejectedHints: policy.rejected,
    feedbackBeliefsTouched: feedback.beliefsTouched,
    feedbackNetConfidenceDelta: feedback.netConfidenceDelta,
    feedbackNetVolatilityDelta: feedback.netVolatilityDelta,
    cumulativeCorrections: round.invalidations().length + round.policyRetractions().length,
  }
  const { summary: reflection } = buildMaintenanceReflection({
    schedule: maintenanceSchedule(
      namespace,
      at,
      ownField(window, "taskTag") ?? "scheduled-task",
      visible,
    ),
    clusters: inspection.clusters,
    metrics: [...history.map((h) => h.metrics), metrics],
  })
  const current = { metrics, reflection }
  return {
    lifecycle,
    insights,
    discovery,
    post,
    inspection,
    current,
    removedIds: [...lifecycle.removedIds, ...post.removedIds].sort(compareUtf8),
    hints: round.surfacePolicyHints(),
    history: summarizeMaintenanceHistory({
      namespaces: [namespace],
      cycles: [...history, current],
    }),
  }
}
