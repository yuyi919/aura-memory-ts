import { Schema } from "effect"
import { captureFields, validId } from "./belief-input.ts"
import { readCausalSnapshot } from "./causal-discovery.ts"
import type { CausalTopology } from "./causal-edges.ts"
import { matchesConcept } from "./concept.ts"
import { routeStateOf } from "./dynamics.ts"
import { readCandidate } from "./concept-surface.ts"
import {
  PolicyOrigin,
  PolicyInput,
  type CausalEvidenceMode,
  type CausalRecord,
  type BeliefResolution,
  type CausalPattern,
  type WinnerVerdict,
} from "./generated/memory.ts"
import { effectiveSourceType } from "./guard.ts"
import { compareUtf8 } from "./lexical.ts"
import { dataList } from "./list-input.ts"
import { textOf } from "./semantic-words.ts"
import { currentVerdict, readVerdicts } from "./winner-verdicts.ts"

const f32 = Math.fround
const decodeOrigin = Schema.decodeUnknownSync(PolicyOrigin, { onExcessProperty: "error" })
type Origin = { readonly confidence: number; readonly label: string }

// @aura-source src/certainty.rs:L288-L307
// @aura-source src/policy.rs:L546-L560
function readOrigins(rows: unknown, records: ReadonlyMap<string, CausalRecord>) {
  const origins = new Map<string, Origin>()
  for (const value of dataList(rows)) {
    const row = decodeOrigin(
      captureFields(value, { optional: ["claimCertainty", "relayedByModel"] }),
    )
    if (
      records.get(row.id)?.namespace !== row.namespace ||
      origins.has(row.id) ||
      !validId(row.sourceType)
    )
      throw new TypeError("Missing, mismatched or repeated policy source")
    if (row.claimCertainty !== undefined) textOf(row.claimCertainty)
    origins.set(row.id, { confidence: f32(row.confidence), label: effectiveSourceType(row) })
  }
  if (origins.size !== records.size) throw new TypeError("Incomplete policy evidence")
  return origins
}

// @aura-source src/belief.rs:L254-L278
export function originConfidence(ids: readonly string[], origins: ReadonlyMap<string, Origin>) {
  let sum = 0
  for (const id of ids.toSorted(compareUtf8)) {
    const origin = origins.get(id)
    if (!origin) throw new TypeError("Missing policy evidence")
    sum = f32(sum + origin.confidence)
  }
  return f32(sum / f32(ids.length))
}

type Winner = {
  readonly belief: BeliefResolution
  readonly prototypeRecordIds: readonly string[]
  readonly unverified: boolean
  readonly refuted: boolean
}

// @aura-source src/belief.rs:L238-L278
// @aura-source src/belief.rs:L456-L524
// @aura-source src/policy.rs:L659-L682
// @aura-issue UP-060 (docs/references/upstream-issues.md#up-060)
function currentWinners(
  beliefs: readonly BeliefResolution[],
  at: number,
  origins: ReadonlyMap<string, Origin>,
  verdicts: ReadonlyMap<string, WinnerVerdict> | undefined,
  scars: ReadonlySet<string>,
) {
  const winners = new Map<string, Winner>()
  for (const b of beliefs) {
    if (b.at !== at) throw new TypeError("Mismatched policy belief time")
    if (b.winnerId === null) continue
    const winner = b.hypotheses.find((h) => h.id === b.winnerId)
    if (!winner) throw new TypeError("Missing policy winner")
    const ids = winner.prototypeRecordIds
    if (b.confidence !== winner.confidence || b.confidence !== originConfidence(ids, origins))
      throw new TypeError("Inconsistent policy confidence")
    const verdict = verdicts ? currentVerdict(verdicts, b, b.winnerId).worldVerdict : undefined
    // @aura-issue UP-109 (docs/references/upstream-issues.md#up-109)
    winners.set(b.beliefId, {
      belief: b,
      prototypeRecordIds: ids,
      unverified: verdict === "EvidenceDebt",
      refuted: verdict === "Refuted" || ids.some((id) => scars.has(id)),
    })
  }
  if (verdicts && verdicts.size !== winners.size) throw new TypeError("Unexpected policy verdict")
  return winners
}

// @aura-source src/policy.rs:L442-L497
// @aura-source src/belief.rs:L1882-L1960
// @aura-issue UP-110 (docs/references/upstream-issues.md#up-110)
function blockedSources(
  patterns: readonly CausalPattern[],
  winners: ReadonlyMap<string, Winner>,
  scars: ReadonlySet<string>,
) {
  const blocked = new Set<string>()
  for (const p of patterns) {
    if (
      (p.causeBeliefId !== null && winners.get(p.causeBeliefId)?.refuted) ||
      (p.effectBeliefId !== null && winners.get(p.effectBeliefId)?.refuted) ||
      p.causeRecordIds.some((id) => scars.has(id)) ||
      p.effectRecordIds.some((id) => scars.has(id))
    )
      blocked.add(p.id)
  }
  return blocked
}

// @aura-source src/policy.rs:L794-L807
// @aura-source src/concept.rs:L573-L644
function conceptIndex(rows: unknown, namespace: string, winners: ReadonlyMap<string, Winner>) {
  const index = new Map<string, string[]>()
  const seen = new Set<string>()
  for (const value of dataList(rows)) {
    const concept = readCandidate(value)
    if (concept.namespace !== namespace || seen.has(concept.id))
      throw new TypeError("Mismatched or repeated policy concept")
    seen.add(concept.id)
    if (concept.state !== "stable" || concept.unverifiedBeliefIds.length) continue
    const sources: BeliefResolution[] = []
    const members = new Set<string>()
    for (const id of concept.beliefIds) {
      const winner = winners.get(id)
      if (!winner) throw new TypeError("Missing policy concept belief")
      // @aura-issue UP-108 (docs/references/upstream-issues.md#up-108)
      if (winner.refuted || winner.unverified)
        throw new TypeError("Unverified policy concept member")
      sources.push(winner.belief)
      for (const rid of winner.prototypeRecordIds) members.add(rid)
      const refs = index.get(id) ?? []
      refs.push(concept.id)
      index.set(id, refs)
    }
    if (
      !matchesConcept(concept, sources) ||
      members.size !== concept.recordIds.length ||
      concept.recordIds.some((id) => !members.has(id))
    )
      throw new TypeError("Inconsistent policy concept evidence")
  }
  for (const ids of index.values()) ids.sort(compareUtf8)
  return index
}

// @aura-source src/policy.rs:L270-L359
export function readPolicyInput(
  input: PolicyInput,
  mode: CausalEvidenceMode,
  topology?: CausalTopology,
) {
  const field = Object.getOwnPropertyDescriptor(input, "verdicts")
  if (field && (!field.enumerable || !Object.hasOwn(field, "value")))
    throw new TypeError("Expected verdict data")
  const verdicts = field ? readVerdicts(field.value) : undefined
  const fields = captureFields(input, {
    optional: ["verdicts"],
    lists: ["origins", "beliefs", "concepts"],
  })
  const { at } = fields
  if (
    Reflect.ownKeys(fields).some((k) => !Object.hasOwn(PolicyInput.fields, k)) ||
    typeof at !== "number" ||
    !Number.isFinite(at) ||
    at < 0
  )
    throw new TypeError("Invalid policy snapshot")
  const {
    records,
    beliefs,
    patterns,
    extraction: { namespace },
  } = readCausalSnapshot(fields.window, fields.beliefs, mode, topology)
  for (const row of records.values())
    if (row.createdAt > at) throw new TypeError("Future policy evidence")
  const origins = readOrigins(fields.origins, records)
  const scars = new Set<string>()
  for (const r of records.values()) if (routeStateOf(r.tags) === "Refuted") scars.add(r.id)
  const winners = currentWinners(beliefs, at, origins, verdicts, scars)
  const concepts = conceptIndex(fields.concepts, namespace, winners)
  const blocked = blockedSources(patterns, winners, scars)
  return { at, namespace, records, origins, winners, concepts, patterns, mode, beliefs, blocked }
}

export type PolicySnapshot = ReturnType<typeof readPolicyInput>
