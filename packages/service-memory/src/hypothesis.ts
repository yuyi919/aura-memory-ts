import { decodeHypothesis } from "./belief-input.ts"
import { beliefExp } from "./belief-exp.ts"
import type { BeliefHypothesis, HypothesisEvidence, HypothesisInput } from "./generated/memory.ts"
import { idfLog } from "./idf-log.ts"
import { compareUtf8 } from "./lexical.ts"
import { tieKey } from "./tie-key.ts"

const f32 = Math.fround

// @aura-source src/belief.rs:L286-L294
function consistencyOf(rows: readonly HypothesisEvidence[], mean: number) {
  if (rows.length === 1) return 1
  let squares = 0
  for (const row of rows) {
    const delta = f32(f32(row.confidence) - mean)
    squares = f32(squares + f32(delta * delta))
  }
  const variance = f32(squares / f32(rows.length - 1))
  return f32(1 / f32(1 + variance))
}

// @aura-source src/belief.rs:L238-L249
export function hypothesisId(beliefId: string, sortedRecordIds: readonly string[]) {
  return tieKey([beliefId, ...sortedRecordIds].join("\0"))
    .toString(16)
    .padStart(12, "0")
}

// @aura-source src/belief.rs:L40-L44
// @aura-source src/belief.rs:L238-L329
// @aura-issue UP-017 (docs/references/upstream-issues.md#up-017)
export function scoreGroup({ at, beliefId, evidence }: HypothesisInput): BeliefHypothesis {
  const rows = evidence.toSorted((a, b) => compareUtf8(a.id, b.id))
  const prototypeRecordIds = rows.map((row) => row.id)
  const id = hypothesisId(beliefId, prototypeRecordIds)
  let confidenceSum = 0
  let supportMass = 0
  let conflictMass = 0
  let latest = 0
  for (const row of rows) {
    confidenceSum = f32(confidenceSum + f32(row.confidence))
    supportMass = f32(supportMass + f32(row.supportMass))
    conflictMass = f32(conflictMass + f32(row.conflictMass))
    latest = Math.max(latest, row.validFrom ?? row.createdAt)
  }
  const confidence = f32(confidenceSum / f32(rows.length))
  const consistency = consistencyOf(rows, confidence)
  const ageDays = (at - latest) / 86_400
  const recency = beliefExp(-ageDays / 14)
  const support = f32(1 + idfLog(f32(1 + supportMass)))
  const penalty = f32(f32(0.35) * idfLog(f32(1 + conflictMass)))
  const strength = f32(f32(f32(support * confidence) * recency) * consistency)
  const score = Math.max(0, f32(strength - penalty))
  return {
    id,
    beliefId,
    prototypeRecordIds,
    score,
    confidence,
    supportMass,
    conflictMass,
    recency,
    consistency,
  }
}

export function scoreHypothesis(input: HypothesisInput): BeliefHypothesis {
  return scoreGroup(decodeHypothesis(input))
}
