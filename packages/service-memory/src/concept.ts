// @aura-source src/concept.rs:L302-L311
import { prepareConcepts } from "./concept-input.ts"
import { canonicalTokens, extractTerms, jaccard } from "./concept-terms.ts"
import type {
  BeliefResolution,
  ConceptBelief,
  ConceptCandidate,
  ConceptDiscovery,
  ConceptInput,
  MemoryRecord,
} from "./generated/memory.ts"
import { idfLog } from "./idf-log.ts"
import { compareUtf8, lowercase } from "./lexical.ts"
import { SdrEncoder, tanimoto } from "./sdr.ts"
import { tieKey, xxh3 } from "./tie-key.ts"

const f32 = Math.fround

type Seed = {
  belief: ConceptBelief
  tokens: Set<string>
  tags: Set<string>
  centroid: Uint16Array
}

// @aura-source src/concept.rs:L403-L414
// @aura-source src/concept.rs:L804-L831
// @aura-source src/concept.rs:L1793-L1811
function seedBuilder(records: ReadonlyMap<string, MemoryRecord>) {
  const sdr = new SdrEncoder()
  const cache = new Map<string, { tokens: Set<string>; bits: Uint16Array }>()
  return (belief: ConceptBelief): Seed => {
    const tokens = new Set<string>()
    const tags = new Set<string>()
    const bits = new Set<number>()
    for (const id of belief.recordIds) {
      const record = records.get(id)
      if (!record) throw new TypeError("Missing concept evidence")
      let features = cache.get(id)
      if (!features) {
        features = { tokens: canonicalTokens(record.content), bits: sdr.encode(record.content) }
        cache.set(id, features)
      }
      for (const token of features.tokens) tokens.add(token)
      for (const tag of record.tags ?? []) {
        tokens.add(lowercase(tag))
        tags.add(tag)
      }
      for (const bit of features.bits) bits.add(bit)
    }
    return { belief, tokens, tags, centroid: Uint16Array.from(bits).sort() }
  }
}

// @aura-source src/concept.rs:L934-L948
function related(left: Set<string>, right: Set<string>) {
  if (!left.size || !right.size) return true
  for (const tag of left) if (right.has(tag)) return true
  return false
}

// @aura-source src/concept.rs:L53-L58
// @aura-source src/concept.rs:L502-L532
// @aura-source src/concept.rs:L891-L1003
function cluster(seeds: Seed[]) {
  const parents = new Map<Seed, Seed>()
  function root(seed: Seed) {
    let next = parents.get(seed)
    while (next) {
      seed = next
      next = parents.get(seed)
    }
    return seed
  }
  let comparisons = 0
  let above = 0
  for (const [i, left] of seeds.entries()) {
    if (left.tokens.size === 0) continue
    for (const right of seeds.slice(i + 1)) {
      if (right.tokens.size === 0) continue
      comparisons++
      if (jaccard(left.tokens, right.tokens) < f32(0.12)) continue
      above++
      if (!related(left.tags, right.tags)) continue
      const from = root(left)
      const to = root(right)
      if (from !== to) parents.set(from, to)
    }
  }
  const groups = new Map<Seed, Seed[]>()
  for (const seed of seeds) {
    const leader = root(seed)
    const group = groups.get(leader) ?? []
    group.push(seed)
    groups.set(leader, group)
  }
  return { comparisons, above, groups }
}

// @aura-source src/concept.rs:L1251-L1305
function cohesionOf(group: Seed[]) {
  let sum = 0
  let pairs = 0
  for (const [i, a] of group.entries()) {
    if (!a.centroid.length) continue
    for (const b of group.slice(i + 1)) {
      if (!b.centroid.length) continue
      sum = f32(sum + tanimoto(a.centroid, b.centroid))
      pairs++
    }
  }
  return pairs === 0 ? 0 : f32(sum / pairs)
}

// @aura-source src/concept.rs:L41-L48
// @aura-source src/concept.rs:L167-L174
// @aura-source src/concept.rs:L647-L672
function metrics(
  group: readonly Pick<ConceptBelief, "confidence" | "supportMass" | "stability">[],
  cohesion: number,
) {
  let supportMass = 0
  let confidence = 0
  let stability = 0
  for (const belief of group) {
    supportMass = f32(supportMass + belief.supportMass)
    confidence = f32(confidence + belief.confidence)
    stability = f32(stability + belief.stability)
  }
  if (!Number.isFinite(supportMass)) throw new RangeError("Concept support overflow")
  confidence = f32(confidence / group.length)
  stability = f32(stability / group.length)
  const support = Math.min(1, idfLog(f32(1 + supportMass)))
  const normalized = f32(stability / f32(stability + 3))
  let score = f32(f32(0.35) * support)
  score = f32(score + f32(0.25 * confidence))
  score = f32(score + f32(f32(0.2) * normalized))
  score = f32(score + f32(f32(0.2) * cohesion))
  const state = score >= 0.75 ? "stable" : score >= 0.5 ? "candidate" : "rejected"
  return { supportMass, confidence, stability, cohesion, abstractionScore: score, state } as const
}

// @aura-source src/concept.rs:L1352-L1371
function stableTags(group: Seed[]) {
  const count = new Map<string, number>()
  for (const { belief } of group)
    for (const tag of belief.tags) count.set(tag, (count.get(tag) ?? 0) + 1)
  return [...count]
    .filter(([, n]) => n * 2 >= group.length)
    .map(([tag]) => tag)
    .sort(compareUtf8)
}

// @aura-source src/concept.rs:L1415-L1450
function signature(group: Seed[]) {
  const bits = new Set<number>()
  for (const seed of group) for (const bit of seed.centroid) bits.add(bit)
  const bytes = new Uint8Array(bits.size * 2)
  const view = new DataView(bytes.buffer)
  for (const [i, bit] of Uint16Array.from(bits).sort().entries()) view.setUint16(i * 2, bit, true)
  return BigInt.asUintN(32, xxh3(bytes)).toString(16).padStart(8, "0")
}

// @aura-source src/concept.rs:L674-L716
function conceptId(key: string) {
  return "c-" + tieKey(key).toString(16).padStart(12, "0")
}

function conceptKey(
  row: Pick<ConceptCandidate, "namespace" | "tags" | "semanticType" | "coreTerms">,
  fingerprint: string,
) {
  return [
    row.namespace,
    row.tags.join(","),
    row.semanticType,
    row.coreTerms.slice(0, 5).join(","),
    fingerprint,
  ].join(":")
}

// @aura-source src/concept.rs:L460-L499
// @aura-source src/concept.rs:L647-L716
export function matchesConcept(row: ConceptCandidate, beliefs: readonly BeliefResolution[]) {
  const fingerprint = row.key.slice(-8)
  if (
    !/^[a-f0-9]{8}$/u.test(fingerprint) ||
    conceptKey(row, fingerprint) !== row.key ||
    conceptId(row.key) !== row.id
  )
    return false
  if (
    beliefs.length < 2 ||
    beliefs.length > 80 ||
    beliefs.some((b) => b.stability < 2 || b.confidence < f32(0.55))
  )
    return false
  function matches(order: readonly BeliefResolution[]) {
    // @aura-issue UP-107 (docs/references/upstream-issues.md#up-107)
    const sources = order.map(({ winnerId, hypotheses, stability, confidence }) => {
      const winner = hypotheses.find((h) => h.id === winnerId)
      if (
        !winner ||
        winner.supportMass < 0 ||
        !Number.isFinite(winner.supportMass) ||
        winner.supportMass !== f32(winner.supportMass)
      )
        throw new TypeError("Invalid winning support")
      return { stability, confidence, supportMass: winner.supportMass }
    })
    const result = metrics(sources, row.cohesion)
    return (
      result.state === row.state &&
      result.abstractionScore === row.abstractionScore &&
      result.confidence === row.confidence &&
      result.stability === row.stability &&
      result.supportMass === row.supportMass
    )
  }
  const byId = beliefs.toSorted((a, b) => compareUtf8(a.beliefId, b.beliefId))
  return matches(byId) || matches(byId.sort((a, b) => b.stability - a.stability))
}

// @aura-source src/concept.rs:L573-L644
// @aura-source src/concept.rs:L674-L716
// @aura-issue UP-026 (docs/references/upstream-issues.md#up-026)
function candidate(group: Seed[], records: ReadonlyMap<string, MemoryRecord>): ConceptCandidate {
  const first = group[0]
  if (!first) throw new TypeError("Expected a nonempty cluster")
  const { namespace, semanticType } = first.belief
  const recordIds = [...new Set(group.flatMap(({ belief }) => belief.recordIds))].sort(compareUtf8)
  const contents = recordIds.map((id) => {
    const row = records.get(id)
    if (!row) throw new TypeError("Missing concept evidence")
    return row.content
  })
  const { coreTerms, shellTerms } = extractTerms(contents)
  const tags = stableTags(group)
  const key = conceptKey({ namespace, tags, semanticType, coreTerms }, signature(group))
  return {
    id: conceptId(key),
    key,
    namespace,
    semanticType,
    beliefIds: group.map(({ belief }) => belief.beliefId).sort(compareUtf8),
    unverifiedBeliefIds: group
      .filter(({ belief }) => belief.worldVerdict === "EvidenceDebt")
      .map(({ belief }) => belief.beliefId)
      .sort(compareUtf8),
    recordIds,
    coreTerms,
    shellTerms,
    tags,
    ...metrics(
      group.map((seed) => seed.belief),
      cohesionOf(group),
    ),
  }
}

// @aura-source src/concept.rs:L357-L399
// @aura-source src/concept.rs:L460-L560
// @aura-source src/concept.rs:L707-L731
export function discoverConcepts(input: ConceptInput): ConceptDiscovery {
  const { records, partitions, seedsFound, seedsCapped } = prepareConcepts(input)
  const makeSeed = seedBuilder(records)
  const candidates: ConceptCandidate[] = []
  const ids = new Set<string>()
  let pairwiseComparisons = 0
  let pairwiseAboveThreshold = 0
  for (const part of partitions.values()) {
    if (part.length < 2) continue
    const { comparisons, above, groups } = cluster(part.map(makeSeed))
    pairwiseComparisons += comparisons
    pairwiseAboveThreshold += above
    for (const group of groups.values()) {
      if (group.length < 2) continue
      const item = candidate(group, records)
      // @aura-issue UP-027 (docs/references/upstream-issues.md#up-027)
      if (ids.has(item.id)) throw new TypeError("Ambiguous concept identity")
      ids.add(item.id)
      candidates.push(item)
    }
  }
  candidates.sort((a, b) => compareUtf8(a.key, b.key))
  return { seedsFound, seedsCapped, pairwiseComparisons, pairwiseAboveThreshold, candidates }
}
