import { validId } from "./belief-input.ts"
import { discoverConcepts } from "./concept.ts"
import { routeStateOf } from "./dynamics.ts"
import type {
  WinnerVerdict,
  BeliefResolution,
  BeliefEvidenceRecord,
  ClaimGroup,
  ConceptBelief,
  ConceptSeedExclusion,
  MemoryRecord,
  WinnerConceptReport,
} from "./generated/memory.ts"
import { ownField } from "./list-input.ts"
import { hasText } from "./model.ts"
import { currentVerdict, readVerdicts } from "./winner-verdicts.ts"

export type WinnerSeed = {
  readonly belief: Omit<ConceptBelief, "worldVerdict">
  readonly winnerId: string
  readonly records: readonly MemoryRecord[]
}

// @aura-source src/concept.rs:L759-L831
// @aura-source src/belief.rs:L515-L518
export function winningSeed(
  claim: ClaimGroup,
  b: BeliefResolution,
  rows: ReadonlyMap<string, BeliefEvidenceRecord>,
): WinnerSeed {
  const winner = b.hypotheses.find((h) => h.id === b.winnerId)
  if (!winner) throw new Error("Missing concept winner")
  // @aura-issue UP-106 (docs/references/upstream-issues.md#up-106)
  const records = winner.prototypeRecordIds.map((id) => {
    const row = rows.get(id)?.record.row.graph.record
    if (!row) throw new Error("Missing winning record")
    // @aura-issue UP-067 (docs/references/upstream-issues.md#up-067)
    return { ...row, tags: [...new Set((ownField(row, "tags") ?? []).filter(hasText))] }
  })
  return {
    winnerId: winner.id,
    records,
    belief: {
      namespace: b.namespace,
      beliefId: b.beliefId,
      semanticType: claim.semanticType,
      tags: claim.tags,
      state: b.state,
      stability: b.stability,
      confidence: b.confidence,
      recordIds: winner.prototypeRecordIds,
      // @aura-issue UP-107 (docs/references/upstream-issues.md#up-107)
      supportMass: winner.supportMass,
    },
  }
}

// @aura-source src/record.rs:L382-L406
// @aura-source src/concept.rs:L759-L799
function exclude(
  seed: WinnerSeed,
  verdict: WinnerVerdict,
): ConceptSeedExclusion["reason"] | undefined {
  // @aura-issue UP-026 (docs/references/upstream-issues.md#up-026)
  if (verdict.worldVerdict === "Refuted") return "refutedBelief"
  // @aura-issue UP-108 (docs/references/upstream-issues.md#up-108)
  if (seed.records.some((r) => routeStateOf(r.tags ?? []) === "Refuted")) return "refutedRecord"
  const { semanticType, tags } = seed.belief
  // @aura-issue UP-097 (docs/references/upstream-issues.md#up-097)
  if (
    !validId(semanticType) ||
    /[:#]/u.test(semanticType) ||
    tags.some((t) => !validId(t) || /[:,]/u.test(t))
  )
    return "ambiguousLabel"
  return undefined
}

// @aura-source src/maintenance_service.rs:L373-L400
export function discoverWinners(
  namespace: string,
  at: number,
  seeds: readonly WinnerSeed[],
  input: readonly WinnerVerdict[],
): WinnerConceptReport {
  const verdicts = readVerdicts(input)
  if (verdicts.size !== seeds.length) throw new TypeError("Expected one verdict per current winner")
  const excluded: ConceptSeedExclusion[] = []
  const beliefs: ConceptBelief[] = []
  const records: MemoryRecord[] = []
  for (const seed of seeds) {
    const { beliefId } = seed.belief
    const verdict = currentVerdict(verdicts, seed.belief, seed.winnerId)
    const reason = exclude(seed, verdict)
    if (reason) {
      excluded.push({ beliefId, reason })
      continue
    }
    beliefs.push({ ...seed.belief, worldVerdict: verdict.worldVerdict })
    for (const row of seed.records) records.push(row)
  }
  return { discovery: discoverConcepts({ namespace, at, beliefs, records }), excluded }
}
