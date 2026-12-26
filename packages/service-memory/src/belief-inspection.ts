import { decodeInspection } from "./belief-input.ts"
import type {
  BeliefInspection,
  BeliefInspectionInput,
  BeliefObservation,
  BeliefInstabilitySummary,
  ContradictionCluster,
} from "./generated/memory.ts"
import { compareUtf8 } from "./lexical.ts"
import { tieKey } from "./tie-key.ts"

const f32 = Math.fround
const high = f32(0.2)
const medium = f32(0.05)

type Member = {
  belief: BeliefObservation
  tags: Set<string>
  visited: boolean
}

// @aura-source src/epistemic_runtime.rs:L259-L260
// @aura-source src/epistemic_runtime.rs:L415-L432
// The summary starts at +0. Rust's sum::<f32>() for a cluster starts at -0.
function mean(
  rows: readonly BeliefObservation[],
  field: "stability" | "volatility",
  initial: number,
) {
  if (!rows.length) return 0
  return f32(rows.reduce((acc, b) => f32(acc + b[field]), initial) / f32(rows.length))
}

// @aura-source src/epistemic_runtime.rs:L240-L280
// @aura-issue UP-021 (docs/references/upstream-issues.md#up-021)
function summarize(
  beliefs: readonly BeliefObservation[],
  contradictionClusterCount: number,
): BeliefInstabilitySummary {
  const count = { resolved: 0, unresolved: 0, singleton: 0, empty: 0 }
  const bands = { low: 0, medium: 0, high: 0 }
  let lowStabilityCount = 0
  for (const belief of beliefs) {
    count[belief.state]++
    if (belief.volatility >= high) bands.high++
    else if (belief.volatility >= medium) bands.medium++
    else bands.low++
    if (belief.stability <= 1) lowStabilityCount++
  }
  return {
    totalBeliefs: beliefs.length,
    ...count,
    contradictionClusterCount,
    highVolatilityCount: bands.high,
    lowStabilityCount,
    avgVolatility: mean(beliefs, "volatility", 0),
    avgStability: mean(beliefs, "stability", 0),
    volatilityBands: bands,
  }
}

// @aura-source src/epistemic_runtime.rs:L373-L454
// @aura-issue UP-023 (docs/references/upstream-issues.md#up-023)
function describeComponent(namespace: string, members: Member[]): ContradictionCluster {
  const beliefs = members.map((member) => member.belief)
  const sorted = beliefs.toSorted((a, b) => compareUtf8(a.beliefId, b.beliefId))
  const beliefIds = sorted.map((b) => b.beliefId)
  const id = tieKey([namespace, ...beliefIds].join("\0"))
    .toString(16)
    .padStart(12, "0")
  const counts = new Map<string, number>()
  const records = new Set<string>()
  let totalConflictMass = -0
  let maxConflictMass = 0
  let unresolvedBeliefCount = 0
  let highVolatilityBeliefCount = 0
  for (const { belief, tags } of members) {
    for (const tag of tags) counts.set(tag, (counts.get(tag) ?? 0) + 1)
    for (const record of belief.recordIds) records.add(record)
    if (belief.state === "unresolved") unresolvedBeliefCount++
    if (belief.volatility >= high) highVolatilityBeliefCount++
    totalConflictMass = f32(totalConflictMass + belief.conflictMass)
    // The pinned Rust build keeps the later operand when +0 and -0 tie.
    if (belief.conflictMass >= maxConflictMass) maxConflictMass = belief.conflictMass
  }
  if (!Number.isFinite(totalConflictMass)) throw new RangeError("Cluster conflict mass overflow")
  const tags = Array.from(counts.keys()).sort(compareUtf8)
  const shared = tags.filter((tag) => (counts.get(tag) ?? 0) >= 2)
  return {
    id,
    namespace,
    beliefIds,
    beliefKeys: sorted.map((b) => b.key),
    recordIds: Array.from(records).sort(compareUtf8),
    sharedTags: shared.length ? shared : tags.slice(0, 3),
    unresolvedBeliefCount,
    highVolatilityBeliefCount,
    avgVolatility: mean(beliefs, "volatility", -0),
    avgStability: mean(beliefs, "stability", -0),
    totalConflictMass,
    maxConflictMass,
  }
}

type Index = Map<string, Member[]>
function add(index: Index, key: string, member: Member) {
  const bucket = index.get(key)
  if (bucket) bucket.push(member)
  else index.set(key, [member])
}

// Each bucket is consumed once. Push newly visited neighbors in the same order as a scan by ID.
function discover(index: Index, key: string, next: Member[]) {
  const bucket = index.get(key)
  if (!bucket) return
  index.delete(key)
  for (const neighbor of bucket) {
    if (neighbor.visited) continue
    neighbor.visited = true
    next.push(neighbor)
  }
}

// @aura-source src/epistemic_runtime.rs:L282-L371
function buildClusters({ namespace, beliefs, recordTags }: ReturnType<typeof decodeInspection>) {
  const nodes: Member[] = []
  const byRecord: Index = new Map()
  const byTag: Index = new Map()
  for (const belief of beliefs) {
    if (
      belief.state !== "unresolved" &&
      belief.volatility < high &&
      belief.stability > 1 &&
      belief.conflictMass <= 0
    )
      continue
    const member: Member = { belief, tags: new Set(), visited: false }
    nodes.push(member)
    for (const id of new Set(belief.recordIds)) {
      add(byRecord, id, member)
      for (const tag of recordTags.get(id) ?? []) member.tags.add(tag)
    }
    for (const tag of member.tags) add(byTag, tag, member)
  }

  const clusters: ContradictionCluster[] = []
  for (const start of nodes) {
    if (start.visited) continue
    start.visited = true
    const stack = [start]
    const members: Member[] = []
    let node = stack.pop()
    while (node) {
      members.push(node)
      const next: Member[] = []
      for (const id of node.belief.recordIds) discover(byRecord, id, next)
      for (const tag of node.tags) discover(byTag, tag, next)
      next.sort((a, b) => compareUtf8(a.belief.beliefId, b.belief.beliefId))
      for (const neighbor of next) stack.push(neighbor)
      node = stack.pop()
    }
    clusters.push(describeComponent(namespace, members))
  }
  return clusters
}

// @aura-source src/epistemic_runtime.rs:L456-L469
export function compareClusters(a: ContradictionCluster, b: ContradictionCluster) {
  return (
    f32(b.avgVolatility) - f32(a.avgVolatility) ||
    f32(b.totalConflictMass) - f32(a.totalConflictMass) ||
    b.beliefIds.length - a.beliefIds.length
  )
}

// @aura-source src/epistemic_runtime.rs:L456-L469
export function inspectBeliefs(input: BeliefInspectionInput): BeliefInspection {
  const snapshot = decodeInspection(input)
  const clusters = buildClusters(snapshot)
  const summary = summarize(snapshot.beliefs, clusters.length)
  clusters.sort(compareClusters)
  return { summary, clusters: clusters.slice(0, snapshot.limit) }
}
