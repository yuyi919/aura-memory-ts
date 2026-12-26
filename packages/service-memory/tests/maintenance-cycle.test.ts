import { Effect } from "effect"
import { expect, test } from "vite-plus/test"
import cycles from "../../../fixtures/golden/phase-4/maintenance-cycle.json" with { type: "json" }
import {
  previewMaintenance,
  type MaintenanceRecord,
  type MaintenanceRun,
  type MaintenanceReport,
} from "../src/index.ts"
import { maintenanceRow, postWindow } from "./post-input.ts"
import { readF32, f32Hex } from "./float-fixture.ts"

type CycleSource = (typeof cycles.cases)[number]["input"]["records"][number]
function readCycleSource(source: CycleSource): MaintenanceRecord {
  const {
    id,
    content,
    tags,
    strength,
    salience,
    confidence,
    activationCount,
    level,
    createdAt,
    causedById,
    metadataOutcome,
    dueDate,
    status,
    completedAt,
  } = source
  const base = maintenanceRow(id, content)
  const {
    evidence: {
      record,
      record: { row },
    },
  } = base
  const graph = {
    ...row.graph,
    record: { ...row.graph.record, tags },
    level,
    activationCount,
    strength: readF32(strength),
    salience: readF32(salience),
    ...(causedById === null ? {} : { causedById }),
  }
  return {
    ...base,
    status,
    completedAt,
    dueDate,
    lastActivated: createdAt,
    evidence: {
      createdAt,
      ...(metadataOutcome === null ? {} : { metadataOutcome }),
      record: { ...record, confidence: readF32(confidence), row: { ...row, graph } },
    },
  }
}

function cycleProjection({
  lifecycle,
  current,
  post,
  removedIds,
  discovery,
  hints,
  history,
}: MaintenanceReport) {
  const { metrics } = current
  const { trends, digest } = history
  const { decay, reflect, epistemic } = lifecycle
  return {
    totalRecords: metrics.totalRecords,
    decayed: decay.decayed,
    decayArchived: decay.archived,
    promoted: reflect.promoted,
    reflectArchived: reflect.archived,
    updatedRecords: epistemic.updatedRecords,
    volatileRecords: metrics.volatileRecords,
    insightsFound: metrics.insightsFound,
    beliefs: discovery.belief.totalBeliefs,
    hypotheses: discovery.belief.totalHypotheses,
    concepts: discovery.concept.discovery.candidates.length,
    patterns: discovery.causal.patterns.length,
    hints: discovery.policy.hints.length,
    surfaced: hints.length,
    feedbackTouched: metrics.feedbackBeliefsTouched,
    feedbackNetConfidenceDelta: f32Hex(metrics.feedbackNetConfidenceDelta),
    feedbackNetVolatilityDelta: f32Hex(metrics.feedbackNetVolatilityDelta),
    beliefChurn: f32Hex(metrics.beliefChurn),
    layerBeliefChurn: f32Hex(discovery.stability.belief.churn),
    merged: post.consolidation.merged,
    archived: metrics.recordsArchived,
    reminders: post.tasks.reminders,
    connections: post.connections.length,
    removedIds,
    records: post.records.map(
      ({
        evidence: {
          record: {
            supportMass,
            conflictMass,
            volatility,
            row: {
              graph: {
                record: { id },
                level,
                strength,
              },
            },
          },
        },
      }) => ({
        id,
        level,
        strength: f32Hex(strength),
        supportMass,
        conflictMass,
        volatility: f32Hex(volatility),
      }),
    ),
    trendCount: trends.snapshotCount,
    avgRejectionRate: f32Hex(trends.avgCausalRejectionRate),
    avgSuppressionRate: f32Hex(trends.avgPolicySuppressionRate),
    summaryCount: digest.summaryCount,
    totalFindings: digest.totalFindings,
    highSeverityFindings: digest.highSeverityFindings,
    topScores: digest.topFindings.map((f) => f32Hex(f.score)),
  }
}

for (const { input, expected, name } of cycles.cases) {
  const sameDay = name === "switches-off"
  test(
    (sameDay
      ? "UP-078 same-day reminder, no overdue finding "
      : "one Forma maintenance pass per Rust cycle ") + name,
    async () => {
      const {
        records: initial,
        decayEnabled,
        reflectEnabled,
        insightsEnabled,
        consolidationEnabled,
        synthesisEnabled,
        archivalEnabled,
      } = input
      expect(input.cycles).toHaveLength(expected.steps.length)
      for (const reversed of [false, true]) {
        let previous: MaintenanceRun | undefined
        let records: readonly MaintenanceRecord[] = initial.map(readCycleSource)
        for (const [i, cycle] of input.cycles.entries()) {
          const window = {
            ...postWindow(...(reversed ? records.toReversed() : records)),
            consolidationEnabled,
            synthesisEnabled,
            archivalEnabled,
          }
          const state: MaintenanceRun = await Effect.runPromise(
            previewMaintenance(
              { window, cycle, decayEnabled, reflectEnabled, insightsEnabled },
              (round) =>
                round.beliefs.flatMap(({ namespace, beliefId, winnerId }) =>
                  winnerId
                    ? [{ namespace, beliefId, winnerId, worldVerdict: "EvidenceDebt" as const }]
                    : [],
                ),
              previous,
            ),
          )
          expect(state.report.insights !== null).toBe(insightsEnabled)
          const actual = cycleProjection(state.report)
          const sample = expected.steps[i]
          if (!sample) throw new Error("Missing Rust cycle")
          if (sameDay) {
            expect(sample.topScores).toStrictEqual(Array.from({ length: i + 1 }, () => "3f5eb852"))
            expect(sample.totalFindings).toBe(i + 1)
            expect(actual.reminders).toStrictEqual(["Due today: Check the tide"])
            expect(actual).toStrictEqual({ ...sample, totalFindings: 0, topScores: [] })
          } else expect(actual).toStrictEqual(sample)
          previous = state
          records = state.report.post.records
        }
      }
    },
  )
}
