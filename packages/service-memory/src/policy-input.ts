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
} from "./generated/memory.ts"
import { effectiveSourceType } from "./guard.ts"
import { compareUtf8 } from "./lexical.ts"
import { dataList } from "./list-input.ts"
import { textOf } from "./semantic-words.ts"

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
}

// @aura-source src/belief.rs:L238-L278
// @aura-source src/belief.rs:L456-L524
// @aura-source src/policy.rs:L659-L682
// @aura-issue UP-060 (docs/references/upstream-issues.md#up-060)
function currentWinners(
  beliefs: readonly BeliefResolution[],
  at: number,
  origins: ReadonlyMap<string, Origin>,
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
    winners.set(b.beliefId, { belief: b, prototypeRecordIds: ids })
  }
  return winners
}

// @aura-source src/policy.rs:L794-L807
// @aura-source src/concept.rs:L573-L644
function conceptIndex(
  rows: unknown,
  namespace: string,
  winners: ReadonlyMap<string, Winner>,
  records: ReadonlyMap<string, CausalRecord>,
) {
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
      sources.push(winner.belief)
      for (const rid of winner.prototypeRecordIds) {
        // @aura-issue UP-108 (docs/references/upstream-issues.md#up-108)
        if (routeStateOf(records.get(rid)?.tags ?? []) === "Refuted")
          throw new TypeError("Refuted policy concept member")
        members.add(rid)
      }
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
  const fields = captureFields(input, { lists: ["origins", "beliefs", "concepts"] })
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
  const winners = currentWinners(beliefs, at, origins)
  const concepts = conceptIndex(fields.concepts, namespace, winners, records)
  return { at, namespace, records, origins, winners, concepts, patterns, mode, beliefs }
}

export type PolicySnapshot = ReturnType<typeof readPolicyInput>
