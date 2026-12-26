import { validId } from "./belief-input.ts"
import { assessCausalEvidence } from "./causal-evidence.ts"
import { readCandidate } from "./concept-surface.ts"
import type {
  CausalPattern,
  ConceptCandidate,
  MemoryRecord,
  PolicyHint,
  RerankCausality,
  RerankEvidence,
} from "./generated/memory.ts"
import { sourceTypeRank } from "./guard.ts"
import type { RankSignal } from "./limited-rerank.ts"
import { dataFields, dataList, ownField } from "./list-input.ts"
import { hasText } from "./model.ts"
import { textOf } from "./semantic-words.ts"

const f = Math.fround
type Records = {
  readonly active: ReadonlyMap<string, MemoryRecord>
  readonly isRefuted: (id: string) => boolean
  readonly blockedBelief: (id: string | null) => boolean
}

function withLists(value: unknown, keys: readonly string[]) {
  const row = dataFields(value)
  for (const key of keys) row[key] = dataList(row[key])
  return row
}

function patternData(value: unknown) {
  const row = withLists(value, ["causeRecordIds", "effectRecordIds"])
  const score = dataFields(row.score)
  const evidence = dataFields(score.evidence)
  evidence.signals = dataFields(evidence.signals)
  score.evidence = evidence
  score.assessment = dataFields(score.assessment)
  row.score = score
  return row
}

// @aura-source src/concept.rs:L182-L215
// @aura-source src/causal.rs:L278-L340
// @aura-source src/policy.rs:L85-L130
export function captureSignals(copy: Record<string, unknown>) {
  if (Object.hasOwn(copy, "concepts"))
    copy.concepts = dataList(copy.concepts).map((item) => readCandidate(dataFields(item)))
  if (Object.hasOwn(copy, "causal")) {
    const row = dataFields(copy.causal)
    row.patterns = dataList(row.patterns).map(patternData)
    copy.causal = row
  }
  if (Object.hasOwn(copy, "hints"))
    copy.hints = dataList(copy.hints).map((item) =>
      withLists(item, [
        "triggerCausalIds",
        "triggerConceptIds",
        "triggerBeliefIds",
        "supportingRecordIds",
        "causeRecordIds",
      ]),
    )
}

function checkScope(
  namespace: string,
  rows: readonly (ConceptCandidate | CausalPattern | PolicyHint)[],
) {
  const ids = new Set<string>(),
    keys = new Set<string>()
  for (const row of rows) {
    if (
      row.namespace !== namespace ||
      !validId(row.id) ||
      !hasText(row.key) ||
      ids.has(row.id) ||
      keys.has(row.key)
    )
      throw new TypeError("Repeated or mismatched rerank source")
    ids.add(row.id)
    keys.add(row.key)
  }
}

function members(ids: readonly string[], records: Records) {
  const distinct = new Set(ids)
  if (!ids.length || distinct.size !== ids.length || ids.some((id) => !records.active.has(id)))
    throw new TypeError("Incomplete rerank membership")
  return distinct
}

function unit(value: number) {
  if (!Number.isFinite(value) || value < 0 || value > 1)
    throw new RangeError("Invalid signal weight")
  return f(value)
}
function boost(map: Map<string, number>, ids: readonly string[], value: number) {
  for (const id of ids) map.set(id, Math.max(map.get(id) ?? 1, value))
}

// @aura-source src/concept.rs:L182-L215
// @aura-source src/recall.rs:L2332-L2348
// @aura-source src/recall.rs:L2392-L2412
function conceptSignal(rows: readonly ConceptCandidate[], records: Records): RankSignal {
  const factors = new Map<string, number>()
  for (const row of rows) {
    members(row.recordIds, records)
    // @aura-issue UP-108 (docs/references/upstream-issues.md#up-108)
    if (row.recordIds.some(records.isRefuted) || row.beliefIds.some(records.blockedBelief))
      throw new TypeError("Refuted concept member")
    const expected =
      row.abstractionScore >= 0.75
        ? "stable"
        : row.abstractionScore >= 0.5
          ? "candidate"
          : "rejected"
    if (!row.beliefIds.length || row.state !== expected)
      throw new TypeError("Inconsistent concept signal")
    if (row.state === "stable") boost(factors, row.recordIds, 1.04)
    else if (row.state === "candidate" && row.abstractionScore >= f(0.7))
      boost(factors, row.recordIds, 1.02)
  }
  return { layer: "concept", cap: 0.04, factors }
}

// @aura-source src/causal.rs:L698-L730
// @aura-source src/causal.rs:L1049-L1066
// @aura-source src/causal.rs:L1187-L1220
function checkPattern(p: CausalPattern, records: Records, mode: RerankCausality["mode"]) {
  const causes = members(p.causeRecordIds, records)
  const effects = members(p.effectRecordIds, records)
  if (
    p.effectRecordIds.some((id) => causes.has(id)) ||
    (p.causeBeliefId !== null &&
      (!validId(p.causeBeliefId) || p.causeBeliefId === p.effectBeliefId)) ||
    (p.effectBeliefId !== null && !validId(p.effectBeliefId))
  )
    throw new TypeError("Invalid causal endpoints")
  const { assessment, evidence, outcomeStability, temporalConsistency } = p.score
  unit(outcomeStability)
  unit(temporalConsistency)
  const checked = assessCausalEvidence(evidence, mode)
  if (
    checked.support < Math.max(causes.size, effects.size) ||
    checked.support > causes.size * effects.size ||
    evidence.effectSignatures > effects.size ||
    evidence.temporalWindows > effects.size ||
    Object.entries(checked).some(([key, value]) => Reflect.get(assessment, key) !== value)
  )
    throw new TypeError("Inconsistent causal assessment")
}

// @aura-source src/recall.rs:L2570-L2588
// @aura-source src/recall.rs:L2632-L2667
// @aura-issue UP-136 (docs/references/upstream-issues.md#up-136)
function causalSignal(
  { mode, patterns }: RerankCausality,
  records: Records,
  blockedCausalIds: Set<string>,
): RankSignal {
  const factors = new Map<string, number>()
  for (const p of patterns) {
    checkPattern(p, records, mode)
    // @aura-issue UP-138 (docs/references/upstream-issues.md#up-138)
    if (
      p.causeRecordIds.some(records.isRefuted) ||
      p.effectRecordIds.some(records.isRefuted) ||
      records.blockedBelief(p.causeBeliefId) ||
      records.blockedBelief(p.effectBeliefId)
    ) {
      blockedCausalIds.add(p.id)
      continue
    }
    const { state } = p.score.assessment
    if (state === "Stable") {
      boost(factors, p.effectRecordIds, 1.03)
      boost(factors, p.causeRecordIds, 1.01)
    } else if (state === "Candidate" && f(p.score.evidence.strength) >= f(0.65)) {
      boost(factors, p.effectRecordIds, 1.015)
    }
  }
  return { layer: "causal", cap: 0.03, factors }
}

// @aura-source src/policy.rs:L390-L415
// @aura-source src/policy.rs:L489-L497
// @aura-source src/policy.rs:L539-L560
function checkHint(row: PolicyHint, records: Records, at: number) {
  const supported = members(row.supportingRecordIds, records)
  members(row.causeRecordIds, records)
  if (
    row.causeRecordIds.some((id) => !supported.has(id)) ||
    row.lastUpdated !== at ||
    row.triggerCausalIds.length !== 1 ||
    !hasText(row.recommendation) ||
    !validId(row.evidenceSourceFloor)
  )
    throw new TypeError("Stale or incomplete policy signal")
  textOf(row.domain)
  for (const keys of [row.triggerCausalIds, row.triggerConceptIds, row.triggerBeliefIds])
    if (!keys.every(validId) || new Set(keys).size !== keys.length)
      throw new TypeError("Invalid policy triggers")
  unit(row.confidence)
  unit(row.utilityScore)
  unit(row.riskScore)
  const strength = unit(row.policyStrength)
  const expected = strength >= 0.75 ? "Stable" : strength >= 0.5 ? "Candidate" : "Rejected"
  if (row.state !== "Suppressed" && row.state !== expected)
    throw new TypeError("Inconsistent policy strength")
  if (
    row.actionKind !== "VerifyFirst" &&
    sourceTypeRank(row.evidenceSourceFloor) < sourceTypeRank("recorded")
  )
    throw new TypeError("Unverified policy action")
  return strength
}

// @aura-source src/recall.rs:L2813-L2842
// @aura-source src/recall.rs:L2884-L2914
// @aura-issue UP-137 (docs/references/upstream-issues.md#up-137)
function policySignal(
  rows: readonly PolicyHint[],
  records: Records,
  at: number,
  blockedCausalIds: ReadonlySet<string>,
): RankSignal {
  const factors = new Map<string, number>(),
    avoided = new Set<string>()
  for (const h of rows) {
    const strength = checkHint(h, records, at)
    if (h.actionKind === "Avoid" && h.state === "Stable") {
      for (const id of h.supportingRecordIds) avoided.add(id)
    } else if (h.actionKind === "Prefer" || h.actionKind === "Recommend") {
      // @aura-issue UP-110 (docs/references/upstream-issues.md#up-110)
      if (
        h.supportingRecordIds.some(records.isRefuted) ||
        h.triggerBeliefIds.some(records.blockedBelief) ||
        h.triggerCausalIds.some((id) => blockedCausalIds.has(id))
      )
        throw new TypeError("Refuted positive policy member")
      if (h.state === "Stable") boost(factors, h.supportingRecordIds, 1.02)
      else if (h.state === "Candidate" && strength >= f(0.7))
        boost(factors, h.supportingRecordIds, 1.01)
    }
  }
  for (const id of avoided) factors.set(id, 0.99)
  return { layer: "policy", cap: 0.02, factors }
}

// @aura-source src/recall_service.rs:L179-L199
// @aura-issue UP-139 (docs/references/upstream-issues.md#up-139)
export function appendSignals(signals: RankSignal[], snapshot: RerankEvidence, records: Records) {
  const concepts = ownField(snapshot, "concepts"),
    causal = ownField(snapshot, "causal"),
    hints = ownField(snapshot, "hints")
  if (concepts !== undefined) {
    checkScope(snapshot.namespace, concepts)
    signals.push(conceptSignal(concepts, records))
  }
  const blockedCausalIds = new Set<string>()
  if (causal !== undefined) {
    checkScope(snapshot.namespace, causal.patterns)
    signals.push(causalSignal(causal, records, blockedCausalIds))
  }
  if (hints !== undefined) {
    checkScope(snapshot.namespace, hints)
    signals.push(policySignal(hints, records, snapshot.at, blockedCausalIds))
  }
}
