import { Schema } from "effect"
import { captureFields } from "./belief-input.ts"
import {
  CausalEvidence,
  CausalEvidenceMode,
  type CausalAssessment,
  type CausalEdgeKind,
} from "./generated/memory.ts"

// @aura-source src/causal.rs:L63-L78
// @aura-source src/causal.rs:L98-L122
// @aura-source src/causal.rs:L236-L252
const decode = Schema.decodeUnknownSync(CausalEvidence, { onExcessProperty: "error" })
const decodeMode = Schema.decodeUnknownSync(CausalEvidenceMode)
const f32 = Math.fround

// @aura-source src/causal.rs:L52-L57
export const maxEdgesPerNamespace = 5000

// @aura-source src/causal.rs:L1049-L1119
// @aura-source src/causal.rs:L1223-L1236
function readEvidence(value: unknown) {
  const fields = captureFields(value)
  fields.signals = captureFields(fields.signals)
  const row = decode(fields)
  const support = row.explicitSupport + row.temporalSupport || 0
  const {
    temporalSupport,
    temporalWindows,
    competingSupport,
    competingOutcomes,
    effectSignatures,
    signals,
  } = row
  if (support + competingSupport > maxEdgesPerNamespace)
    throw new RangeError("Evidence exceeds the namespace edge budget")
  if (temporalWindows > temporalSupport || (temporalSupport > 0 && temporalWindows === 0))
    throw new TypeError("Inconsistent temporal windows")
  if (competingOutcomes > competingSupport || (competingSupport > 0 && competingOutcomes === 0))
    throw new TypeError("Inconsistent competing outcomes")
  if (effectSignatures > support || (support > 0 && !effectSignatures))
    throw new TypeError("Inconsistent effect signatures")
  if (!support && (signals.positive || signals.negative || row.normalizedLift || row.strength))
    throw new TypeError("Missing supporting edges")
  return { row, support }
}

// @aura-source src/causal.rs:L127-L151
// @aura-source src/causal.rs:L188-L222
// @aura-issue UP-039 (docs/references/upstream-issues.md#up-039)
export function classifyCausalSignals(
  row: CausalEvidence,
  competitionRatio: number,
): CausalEdgeKind {
  if (competitionRatio > 0.5) return "precedes"
  if (row.signals.negative > row.signals.positive) return "refutes"
  return f32(row.normalizedLift) > f32(0.2) ? "causes" : "enables"
}

// @aura-source src/causal.rs:L1293-L1323
function repeatedEvidence(row: CausalEvidence, mode: CausalEvidenceMode) {
  if (row.explicitSupport >= 2 || row.temporalWindows >= 2) return true
  if (mode === "ExplicitTrusted") return row.explicitSupport > 0
  return (
    mode === "TemporalClusterRecovery" &&
    row.temporalSupport >= 2 &&
    row.explicitSupport === 0 &&
    row.competingSupport === 0 &&
    row.effectSignatures <= 1 &&
    row.signals.negative === 0 &&
    row.signals.positive > 0
  )
}

// @aura-source src/causal.rs:L1341-L1356
function share(count: number, total: number, empty: number) {
  if (total === 0) return empty
  return count === 0 ? 0 : f32(count / total)
}

// @aura-source src/causal.rs:L1341-L1403
function checkCompetition(row: CausalEvidence, support: number, mode: CausalEvidenceMode) {
  const { explicitSupport, competingSupport, competingOutcomes, effectSignatures, signals } = row
  const total = support + competingSupport
  const competitionRatio = share(competingSupport, total, 0)
  const explicitTotal = explicitSupport + competingSupport
  const explicitDominance = share(explicitSupport, explicitTotal, 1)
  const variants = competingOutcomes + Number(explicitSupport > 0)
  const diverse = explicitSupport >= 2 && effectSignatures > 1
  const trusted = mode === "ExplicitTrusted" && explicitSupport > 0
  const consistent = trusted
    ? signals.positive === 0 || signals.negative === 0
    : (variants <= 1 || explicitDominance > f32(0.7)) &&
      !(diverse && variants <= 1) &&
      !(diverse && signals.positive >= 2 && signals.negative >= 2)
  return {
    competitionRatio,
    explicitDominance,
    competitionMet: competitionRatio <= 0.5 && consistent,
  }
}

// @aura-source src/causal.rs:L48-L50
// @aura-source src/causal.rs:L701-L729
// @aura-source src/causal.rs:L1325-L1327
// @aura-source src/causal.rs:L1284-L1291
// @aura-issue UP-040 (docs/references/upstream-issues.md#up-040)
export function assessCausalEvidence(
  input: CausalEvidence,
  mode: CausalEvidenceMode = "StrictRepeatedWindows",
): CausalAssessment {
  const policy = decodeMode(mode)
  const { row, support } = readEvidence(input)
  const supportMet = support >= 2
  const repeated = repeatedEvidence(row, policy)
  const competition = checkCompetition(row, support, policy)
  const accepted = supportMet && repeated && competition.competitionMet
  const strength = f32(row.strength)
  const state = !accepted || strength < 0.5 ? "Rejected" : strength >= 0.75 ? "Stable" : "Candidate"
  const label = classifyCausalSignals(row, competition.competitionRatio)
  // @aura-issue UP-041 (docs/references/upstream-issues.md#up-041)
  const missingPolarity = label === "causes" && row.signals.positive <= row.signals.negative
  const kind =
    !supportMet || !repeated || (state === "Rejected" && label !== "precedes") || missingPolarity
      ? null
      : label
  return { support, supportMet, repeated, ...competition, state, kind }
}
