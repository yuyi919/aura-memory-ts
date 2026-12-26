import { resolveBelief } from "./belief-resolution.ts"
import { readRound } from "./belief-round-input.ts"
import type {
  BeliefEvidenceRecord,
  BeliefResolution,
  BeliefRoundInput,
  BeliefRoundReport,
  ClaimGroup,
  HypothesisEvidence,
  WinnerConceptReport,
  WinnerVerdict,
} from "./generated/memory.ts"
import { ownField } from "./list-input.ts"
import { tieKey } from "./tie-key.ts"
import { discoverWinners, winningSeed, type WinnerSeed } from "./winner-concepts.ts"

type Active = { readonly witness: string; readonly resolution: BeliefResolution }

// @aura-source src/belief.rs:L233-L252
// @aura-source src/belief.rs:L374-L391
// @aura-source src/record.rs:L262-L264
// @aura-source src/belief.rs:L1534-L1544
// @aura-issue UP-105 (docs/references/upstream-issues.md#up-105)
function prepare(claim: ClaimGroup, sources: ReadonlyMap<string, BeliefEvidenceRecord>) {
  const parts = [claim.key]
  const opposingIds: string[] = []
  const evidence = claim.recordIds.map((id): HypothesisEvidence => {
    const entry = sources.get(id)
    if (!entry) throw new TypeError("Missing active claim member")
    const {
      createdAt,
      record: {
        confidence,
        supportMass,
        conflictMass,
        row: {
          graph: { record, sourceType },
        },
      },
    } = entry
    const validFrom = ownField(record, "validFrom")
    const validUntil = ownField(record, "validUntil")
    if (claim.semanticType === "contradiction") opposingIds.push(id)
    for (const item of [
      id,
      record.content,
      createdAt,
      validFrom ?? null,
      validUntil ?? null,
      sourceType,
    ])
      parts.push(JSON.stringify(item))
    return {
      id,
      namespace: claim.namespace,
      createdAt,
      confidence,
      supportMass,
      conflictMass,
      ...(validFrom === undefined ? {} : { validFrom }),
      ...(validUntil === undefined ? {} : { validUntil }),
    }
  })
  const witness = "[" + parts.join(",") + "]"
  const beliefId = "b-" + tieKey(witness).toString(16).padStart(16, "0")
  return { witness, beliefId, opposingIds, evidence }
}

function freezeResolution(item: BeliefResolution) {
  for (const h of item.hypotheses) {
    Object.freeze(h.prototypeRecordIds)
    Object.freeze(h)
  }
  Object.freeze(item.hypotheses)
  return Object.freeze(item)
}

// @aura-source src/maintenance_service.rs:L351-L364
// @aura-source src/belief.rs:L1528-L1640
export class BeliefRound {
  readonly #seeds: WinnerSeed[] = []
  readonly #active = new Map<string, Active>()
  readonly at: number
  readonly namespace: string
  readonly claims: readonly ClaimGroup[]
  readonly beliefs: readonly BeliefResolution[]
  readonly report: BeliefRoundReport

  constructor(input: BeliefRoundInput, previous?: BeliefRound) {
    const { namespace, at, claims, edges, sources } = readRound(input)
    const prior = previous === undefined ? undefined : previous.#active
    if (previous && (previous.namespace !== namespace || previous.at > at))
      throw new TypeError("Mismatched or out-of-order belief history")
    this.namespace = namespace
    this.at = at
    let retained = 0,
      revisions = 0,
      resolved = 0,
      totalHypotheses = 0
    const beliefs = claims.map((claim) => {
      Object.freeze(claim.recordIds)
      Object.freeze(claim.tags)
      Object.freeze(claim)
      const { beliefId, witness, evidence, opposingIds } = prepare(claim, sources)
      const old = prior?.get(beliefId)
      if (this.#active.has(beliefId) || (old && old.witness !== witness))
        throw new Error("Colliding belief identity")
      if (old) retained++
      const winnerId = old?.resolution.winnerId
      const resolution = freezeResolution(
        resolveBelief({
          group: { namespace, beliefId, evidence, at },
          contradictions: edges.get(claim.key) ?? [],
          opposingIds,
          previous:
            old && winnerId
              ? { namespace, beliefId, winnerId, stability: old.resolution.stability }
              : null,
        }),
      )
      if (winnerId && resolution.winnerId !== winnerId) revisions++
      if (resolution.winnerId !== null) {
        resolved++
        this.#seeds.push(winningSeed(claim, resolution, sources))
      }
      totalHypotheses += resolution.hypotheses.length
      this.#active.set(beliefId, { witness, resolution })
      return resolution
    })
    this.claims = Object.freeze(claims)
    this.beliefs = Object.freeze(beliefs)
    const totalBeliefs = beliefs.length
    this.report = Object.freeze({
      beliefsCreated: totalBeliefs - retained,
      beliefsPruned: (prior?.size ?? 0) - retained,
      revisions,
      resolved,
      unresolved: totalBeliefs - resolved,
      totalBeliefs,
      totalHypotheses,
      churnRate: Math.fround(Math.fround(revisions) / Math.fround(Math.max(totalBeliefs, 1))),
    })
    Object.freeze(this)
  }

  discoverConcepts(verdicts: readonly WinnerVerdict[]): WinnerConceptReport {
    return discoverWinners(this.namespace, this.at, this.#seeds, verdicts)
  }
}
