import { Schema } from "effect"
import { captureFields, validId } from "./belief-input.ts"
import { rankHypotheses } from "./belief-resolution.ts"
import { readCausalWindow, type CausalTopology } from "./causal-edges.ts"
import { scoreCausalGroup } from "./causal-score.ts"
import {
  BeliefResolution,
  CausalEvidenceMode,
  type CausalDiscovery,
  type CausalExtraction,
  type CausalPattern,
  type CausalRecord,
  type CausalSupport,
  type CausalWindow,
} from "./generated/memory.ts"
import { hypothesisId } from "./hypothesis.ts"
import { compareUtf8 } from "./lexical.ts"
import { dataList } from "./list-input.ts"
import { tieKey } from "./tie-key.ts"

const decodeMode = Schema.decodeUnknownSync(CausalEvidenceMode)
const decodeBelief = Schema.decodeUnknownSync(BeliefResolution, { onExcessProperty: "error" })

type Endpoint = { readonly kind: "belief" | "record"; readonly id: string }
type Group = { readonly edges: CausalSupport[]; explicit: number }

function readResolution(value: unknown) {
  const copy = captureFields(value, { lists: ["hypotheses"] })
  if (!Array.isArray(copy.hypotheses)) throw new TypeError("Missing causal hypotheses")
  copy.hypotheses = copy.hypotheses.map((h: unknown) =>
    captureFields(h, { lists: ["prototypeRecordIds"] }),
  )
  const belief = decodeBelief(copy)
  const { state, winnerId, hypotheses } = belief
  if (!Number.isFinite(belief.at) || belief.at < 0 || !validId(belief.beliefId))
    throw new TypeError("Invalid causal belief")
  for (const h of hypotheses) {
    if (
      h.beliefId !== belief.beliefId ||
      !Number.isFinite(h.score) ||
      h.score < 0 ||
      h.score !== Math.fround(h.score)
    )
      throw new TypeError("Invalid causal hypothesis")
  }
  const ranked = rankHypotheses(hypotheses, state === "unresolved")
  if (
    state !== ranked.state ||
    ranked.winnerId !== winnerId ||
    belief.score !== (ranked.first?.score ?? 0)
  )
    throw new TypeError("Inconsistent causal belief resolution")
  return belief
}

// @aura-source src/belief.rs:L238-L249
// @aura-source src/belief.rs:L1833-L1839
// @aura-source src/causal.rs:L1128-L1151
// @aura-issue UP-049 (docs/references/upstream-issues.md#up-049)
function endpoints(
  namespace: string,
  records: ReadonlyMap<string, CausalRecord>,
  beliefs: readonly BeliefResolution[],
) {
  const groups = new Set<string>()
  const members = new Set<string>()
  const owners = new Map<string, Endpoint>()
  for (const belief of beliefs) {
    const { beliefId, at } = belief
    if (belief.namespace !== namespace || groups.has(beliefId))
      throw new TypeError("Mismatched or repeated causal belief")
    groups.add(beliefId)
    const winner: Endpoint = { kind: "belief", id: beliefId }
    const seen = new Set<string>()
    for (const hyp of belief.hypotheses) {
      const ids = hyp.prototypeRecordIds
      for (const rid of ids) {
        const row = records.get(rid)
        if (!row || row.createdAt > at || members.has(rid))
          throw new TypeError("Missing or duplicate causal member")
        members.add(rid)
        if (hyp.id === belief.winnerId) owners.set(rid, winner)
      }
      if (
        !ids.length ||
        seen.has(hyp.id) ||
        hyp.id !== hypothesisId(beliefId, ids.toSorted(compareUtf8))
      )
        throw new TypeError("Invalid causal membership identity")
      seen.add(hyp.id)
    }
  }
  return (id: string): Endpoint => {
    const owner = owners.get(id)
    if (owner) return owner
    const record: Endpoint = { kind: "record", id }
    owners.set(id, record)
    return record
  }
}

// @aura-source src/causal.rs:L1000-L1018
// @aura-source src/causal.rs:L1436-L1448
// @aura-issue UP-050 (docs/references/upstream-issues.md#up-050)
function patternKey(namespace: string, cause: Endpoint, effect: Endpoint) {
  const unsafe = ({ kind, id }: Endpoint) =>
    id.includes("→") || (kind === "belief" && id.startsWith("orphan:"))
  if (namespace.includes(":") || namespace.includes("→") || unsafe(cause) || unsafe(effect))
    return JSON.stringify([namespace, cause.kind, cause.id, effect.kind, effect.id]).replaceAll(
      "→",
      "\\u2192",
    )
  const part = ({ kind, id }: Endpoint) => (kind === "belief" ? id : "orphan:" + id)
  return namespace + ":" + part(cause) + "→" + part(effect)
}

// @aura-source src/causal.rs:L964-L1066
function groupEdges(extraction: CausalExtraction, endpoint: (id: string) => Endpoint) {
  const groups = new Map<Endpoint, Map<Endpoint, Group>>()
  for (const { support } of extraction.edges) {
    const cause = endpoint(support.causeId),
      effect = endpoint(support.effectId)
    if (cause === effect) continue
    const targets = groups.get(cause) ?? new Map<Endpoint, Group>()
    const group: Group = targets.get(effect) ?? { edges: [], explicit: 0 }
    group.edges.push(support)
    if (support.explicit) group.explicit++
    targets.set(effect, group)
    groups.set(cause, targets)
  }
  return groups
}

// @aura-source src/causal.rs:L1067-L1126
function resolvePatterns(
  records: ReadonlyMap<string, CausalRecord>,
  extraction: CausalExtraction,
  beliefs: readonly BeliefResolution[],
  mode: CausalEvidenceMode,
) {
  const { namespace } = extraction
  const groups = groupEdges(extraction, endpoints(namespace, records, beliefs))
  const patterns: CausalPattern[] = []
  const ids = new Set<string>()
  for (const [cause, targets] of groups) {
    let total = 0,
      variants = 0
    for (const { explicit } of targets.values()) {
      total += explicit
      if (explicit > 0) variants++
    }
    for (const [effect, { edges, explicit }] of targets) {
      const key = patternKey(namespace, cause, effect)
      const id = "ca-" + tieKey(key).toString(16).padStart(12, "0")
      if (ids.has(id)) throw new TypeError("Colliding causal pattern identity")
      ids.add(id)
      const score = scoreCausalGroup(
        records,
        {
          edges,
          competingSupport: total - explicit,
          competingOutcomes: variants - Number(explicit > 0),
        },
        mode,
      )
      patterns.push({
        id,
        key,
        namespace,
        score,
        causeBeliefId: cause.kind === "belief" ? cause.id : null,
        effectBeliefId: effect.kind === "belief" ? effect.id : null,
        causeRecordIds: [...new Set(edges.map((e) => e.causeId))],
        effectRecordIds: [...new Set(edges.map((e) => e.effectId))].sort(compareUtf8),
      })
    }
  }
  return patterns.sort((a, b) => compareUtf8(a.key, b.key))
}

// @aura-source src/causal.rs:L679-L786
// @aura-issue UP-052 (docs/references/upstream-issues.md#up-052)
export function summarizeCausalPatterns(patterns: readonly CausalPattern[]) {
  let supportMet = 0,
    repeated = 0,
    competitionMet = 0,
    blockedEvidence = 0,
    blockedCompetition = 0
  let stable = 0,
    rejected = 0,
    sum = 0
  for (const { score } of patterns) {
    const gate = score.assessment
    if (gate.supportMet) supportMet++
    if (gate.repeated) repeated++
    if (gate.competitionMet) competitionMet++
    if (!gate.supportMet || !gate.repeated) blockedEvidence++
    else if (!gate.competitionMet) blockedCompetition++
    if (gate.state === "Stable") stable++
    if (gate.state === "Rejected") rejected++
    sum = Math.fround(sum + score.evidence.strength)
  }
  return {
    supportMet,
    repeated,
    competitionMet,
    blockedEvidence,
    blockedCompetition,
    stable,
    rejected,
    averageStrength: patterns.length ? Math.fround(sum / patterns.length) : 0,
  }
}

export function readCausalSnapshot(
  window: unknown,
  input: unknown,
  mode: CausalEvidenceMode,
  topology?: CausalTopology,
) {
  const rule = decodeMode(mode)
  const { records, extraction } = readCausalWindow(window, topology)
  const beliefs = dataList(input).map(readResolution)
  const patterns = resolvePatterns(records, extraction, beliefs, rule)
  return { records, beliefs, mode: rule, extraction, patterns }
}

// @aura-source src/causal.rs:L554-L681
// @aura-issue UP-051 (docs/references/upstream-issues.md#up-051)
export function discoverCausalPatterns(
  window: CausalWindow,
  beliefs: readonly BeliefResolution[] = [],
  mode: CausalEvidenceMode = "StrictRepeatedWindows",
  topology?: CausalTopology,
): CausalDiscovery {
  const { mode: rule, extraction, patterns } = readCausalSnapshot(window, beliefs, mode, topology)
  return { mode: rule, extraction, patterns, ...summarizeCausalPatterns(patterns) }
}
