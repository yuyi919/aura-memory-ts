import { Schema } from "effect"
import {
  LearningReview,
  type CandidatePreview,
  type LearnedEntry,
  type LearnedMapSnapshot,
  type LearningCandidate,
  type LearningCyclePreview,
  type LearningDisagreement,
  type LearningWindow,
} from "./generated/memory.ts"
import { LearnedCanonicalMap } from "./learned-map.ts"
import { previewLearningCandidates } from "./learning-gaps.ts"
import { compareUtf8 } from "./lexical.ts"
import { dataFields, dataList, ownField } from "./list-input.ts"
import { cycleValue } from "./maintenance-lifecycle.ts"

const decodeReview = Schema.decodeUnknownSync(LearningReview, { onExcessProperty: "error" })
const f = Math.fround

function captureReview(input: LearningReview) {
  const data = dataFields(input)
  data.approved = dataList(data.approved).map((item) => {
    const row = dataFields(item)
    row.evidence = dataFields(row.evidence)
    return row
  })
  return decodeReview(data)
}

function matches(candidate: LearningCandidate, approval: LearningCandidate) {
  const a = candidate.evidence,
    b = approval.evidence
  return (
    candidate.canonical === approval.canonical &&
    candidate.source === approval.source &&
    Object.is(candidate.confidence, approval.confidence) &&
    a.leftId === b.leftId &&
    a.rightId === b.rightId &&
    a.support === b.support &&
    Object.is(a.tanimoto, b.tanimoto) &&
    a.temporal === b.temporal &&
    a.dnaLayer === b.dnaLayer &&
    a.timeWindow === b.timeWindow
  )
}

// @aura-source src/learner.rs:L498-L546
// @aura-issue UP-130 (docs/references/upstream-issues.md#up-130)
function approvals(discovery: CandidatePreview, review: LearningReview) {
  if (discovery.namespace !== review.namespace || discovery.at !== review.at)
    throw new TypeError("Mismatched learning review")
  if (discovery.gapsFound !== discovery.inspected.length)
    throw new RangeError("Cannot approve a truncated learning window")
  const pending = new Map(discovery.candidates.map((row) => [row.token, row]))
  const accepted = new Set<string>()
  for (const row of review.approved) {
    const candidate = pending.get(row.token)
    if (!candidate || !matches(candidate, row)) throw new TypeError("Invalid learning approval")
    pending.delete(row.token)
    accepted.add(row.token)
  }
  return accepted
}

// @aura-source src/learner.rs:L797-L829
function confirm(
  current: LearningCandidate,
  prior: LearnedEntry | undefined,
  at: number,
  boost: number,
): LearnedEntry {
  const { token, canonical, source, confidence } = current
  if (!prior)
    return {
      token,
      canonical,
      source,
      confidence,
      observations: 1,
      discoveredAt: at,
      lastConfirmed: at,
    }
  if (prior.observations === 0xffff_ffff) throw new RangeError("Learning observation overflow")
  return {
    ...prior,
    confidence: Math.min(1, f(prior.confidence + boost)),
    observations: prior.observations + 1,
    source: prior.source === source ? source : "multi_source",
    lastConfirmed: at,
  }
}

// @aura-source src/learner.rs:L854-L868
// @aura-issue UP-134 (docs/references/upstream-issues.md#up-134)
function trim(
  entries: Map<string, LearnedEntry>,
  previous: ReadonlyMap<string, LearnedEntry>,
  limit: number,
) {
  const evicted: string[] = []
  if (entries.size > limit) {
    const victims = [...entries.values()]
      .filter((row) => row.source !== "seed")
      .sort(
        (a, b) =>
          a.confidence - b.confidence ||
          Number(previous.has(a.token)) - Number(previous.has(b.token)) ||
          compareUtf8(b.token, a.token),
      )
    for (const { token } of victims) {
      if (entries.size <= limit) break
      entries.delete(token)
      evicted.push(token)
    }
  }
  return Object.freeze(evicted.sort(compareUtf8))
}

// @aura-source src/learner.rs:L80-L94
// @aura-source src/learner.rs:L787-L875
export function previewLearningCycle(
  window: LearningWindow,
  previous: LearnedMapSnapshot,
  input: LearningReview,
): LearningCyclePreview {
  if (previous === undefined) throw new TypeError("Missing learning state")
  const review = captureReview(input)
  const { namespace, at, previousCycles } = review
  const maxLearnedPairs = ownField(review, "maxLearnedPairs") ?? 50_000
  const settings = {
    namespace,
    maxLearnedPairs,
    minConfidence: ownField(review, "minConfidence") ?? 0.3,
  }
  const snapshot = new LearnedCanonicalMap(settings, previous).snapshot(namespace)
  const cycles = cycleValue(previousCycles)
  if (cycles === 0xffff_ffff_ffff_ffffn) throw new RangeError("Learning cycle overflow")
  if (
    snapshot.totalCycles !== previousCycles ||
    (cycles > 0n && snapshot.lastCycle >= at) ||
    snapshot.entries.some((row) => row.lastConfirmed > at)
  )
    throw new RangeError("Stale learning cycle")
  const discovery = previewLearningCandidates(window)
  const accepted = approvals(discovery, review)
  const boost = f(ownField(review, "confidenceBoost") ?? 0.15),
    decay = f(ownField(review, "confidenceDecay") ?? 0.92)
  const existing = new Map(snapshot.entries.map((row) => [row.token, row]))
  const entries = new Map<string, LearnedEntry>()
  const conflicts: LearningDisagreement[] = [],
    protectedSeeds: string[] = [],
    expired: string[] = []
  let newPairs = 0,
    confirmedPairs = 0,
    decayedPairs = 0
  for (const proposal of discovery.candidates) {
    const { token, canonical } = proposal
    const prior = existing.get(token)
    // @aura-issue UP-131 (docs/references/upstream-issues.md#up-131)
    if (prior && prior.canonical !== canonical) {
      conflicts.push(
        Object.freeze({ existing: Object.freeze({ token, canonical: prior.canonical }), proposal }),
      )
      continue
    }
    if (!accepted.has(token)) continue
    // @aura-issue UP-132 (docs/references/upstream-issues.md#up-132)
    if (prior?.source === "seed") {
      protectedSeeds.push(token)
      continue
    }
    entries.set(token, confirm(proposal, prior, at, boost))
    if (prior) confirmedPairs++
    else newPairs++
  }
  for (const prior of snapshot.entries) {
    const { token } = prior
    if (entries.has(token)) continue
    if (prior.source === "seed") {
      entries.set(token, prior)
      continue
    }
    decayedPairs++
    const confidence = f(prior.confidence * decay)
    if (confidence < f(0.05)) expired.push(token)
    else entries.set(token, { ...prior, confidence })
  }
  const evicted = trim(entries, existing, maxLearnedPairs)
  // @aura-issue UP-133 (docs/references/upstream-issues.md#up-133)
  const next = new LearnedCanonicalMap(settings, {
    namespace,
    version: 1,
    entries: [...entries.values()],
    totalCycles: String(cycles + 1n),
    lastCycle: at,
  }).snapshot(namespace)
  const minimum = f(settings.minConfidence)
  // @aura-source src/learner.rs:L432-L436
  const totalActive = next.entries.reduce(
    (count, row) => count + Number(row.confidence >= minimum),
    0,
  )
  return Object.freeze({
    discovery,
    next,
    newPairs,
    confirmedPairs,
    decayedPairs,
    totalActive,
    evicted,
    expired: Object.freeze(expired),
    protectedSeeds: Object.freeze(protectedSeeds),
    conflicts: Object.freeze(conflicts),
  })
}
