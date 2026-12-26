import { validId } from "./belief-input.ts"
import { rankHypotheses } from "./belief-resolution.ts"
import type {
  BeliefHypothesis,
  BeliefResolution,
  MemoryRecord,
  WinnerVerdict,
} from "./generated/memory.ts"
import { hypothesisId } from "./hypothesis.ts"
import { currentVerdict, readVerdicts } from "./winner-verdicts.ts"
import { compareUtf8 } from "./lexical.ts"
import type { RankSignal } from "./limited-rerank.ts"

// @aura-source src/recall.rs:L1889-L1906
// @aura-source src/recall.rs:L1995-L2009
function factor(b: BeliefResolution, h: BeliefHypothesis) {
  switch (b.state) {
    case "resolved":
      return h.id === b.winnerId ? 1.05 : 0.95
    case "singleton":
      return 1.02
    case "unresolved":
      return 0.97
    case "empty":
      return 1
  }
}

// @aura-source src/belief.rs:L238-L249
// @aura-source src/belief.rs:L456-L524
function checkResolution(b: BeliefResolution) {
  const { first, state, winnerId } = rankHypotheses(b.hypotheses, b.state === "unresolved")
  if (
    state !== b.state ||
    winnerId !== b.winnerId ||
    b.score !== (first?.score ?? 0) ||
    b.confidence !== (first?.confidence ?? 0) ||
    !Number.isSafeInteger(b.stability) ||
    b.stability < 0 ||
    (winnerId === null) !== (b.stability === 0)
  )
    throw new TypeError("Inconsistent rerank resolution")
  const seen = new Set<string>()
  let support = 0,
    conflict = 0
  for (const h of b.hypotheses) {
    const members = h.prototypeRecordIds
    if (
      !members.length ||
      h.beliefId !== b.beliefId ||
      seen.has(h.id) ||
      h.id !== hypothesisId(b.beliefId, members.toSorted(compareUtf8)) ||
      ![h.score, h.supportMass, h.conflictMass, h.confidence, h.recency, h.consistency].every(
        (v) => Number.isFinite(v) && v >= 0,
      ) ||
      h.confidence > 1 ||
      h.recency > 1 ||
      h.consistency > 1 ||
      h.score !== Math.fround(h.score)
    )
      throw new TypeError("Invalid rerank hypothesis")
    seen.add(h.id)
    support = Math.fround(support + h.supportMass)
    conflict = Math.fround(conflict + h.conflictMass)
  }
  if (
    !Number.isFinite(support) ||
    !Number.isFinite(conflict) ||
    b.supportMass !== support ||
    b.conflictMass !== conflict
  )
    throw new TypeError("Inconsistent rerank evidence")
}

// @aura-source src/belief.rs:L1820-L1839
// @aura-source src/recall.rs:L1976-L2009
export function beliefSignal(
  namespace: string,
  at: number,
  records: ReadonlyMap<string, MemoryRecord>,
  beliefs: readonly BeliefResolution[],
  scars: ReadonlySet<string>,
  input: readonly WinnerVerdict[] | undefined,
): RankSignal & {
  readonly excluded: ReadonlySet<string>
  readonly rejectedBeliefs: ReadonlySet<string>
  readonly rejectedMembers: ReadonlySet<string>
} {
  const verdicts = input === undefined ? undefined : readVerdicts(input)
  const rejectedBeliefs = new Set<string>()
  const rejectedMembers = new Set<string>()
  let winners = 0
  const groups = new Set<string>()
  const factors = new Map<string, number>()
  const excluded = new Set<string>()
  for (const belief of beliefs) {
    if (
      belief.namespace !== namespace ||
      belief.at !== at ||
      !validId(belief.beliefId) ||
      groups.has(belief.beliefId)
    )
      throw new TypeError("Invalid rerank belief scope")
    groups.add(belief.beliefId)
    checkResolution(belief)
    for (const h of belief.hypotheses) {
      const winner = h.id === belief.winnerId
      let value = factor(belief, h)
      // @aura-source src/belief.rs:L168-L206
      // @aura-issue UP-139 (docs/references/upstream-issues.md#up-139)
      if (winner) {
        winners++
        const verdict = verdicts ? currentVerdict(verdicts, belief, h.id).worldVerdict : undefined
        if (verdict === "Refuted" || h.prototypeRecordIds.some((id) => scars.has(id))) {
          value = 1
          rejectedBeliefs.add(belief.beliefId)
          for (const id of h.prototypeRecordIds) rejectedMembers.add(id)
        }
      }
      for (const id of h.prototypeRecordIds) {
        if (!records.has(id) || factors.has(id))
          throw new TypeError("Missing or ambiguous rerank member")
        factors.set(id, value)
        // @aura-source src/recall.rs:L2115-L2139
        if ((belief.state === "resolved" && !winner) || rejectedMembers.has(id)) excluded.add(id)
      }
    }
  }
  if (verdicts && verdicts.size !== winners) throw new TypeError("Unexpected rerank verdict")
  return { layer: "belief", cap: 0.05, factors, excluded, rejectedBeliefs, rejectedMembers }
}
