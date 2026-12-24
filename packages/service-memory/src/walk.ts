// @aura-source src/recall.rs:L31-L45
// @aura-source src/recall.rs:L86-L92
// @aura-source src/record.rs:L35-L91
import { topHits } from "./bm25.ts"
import type { Hit, MemoryRecord } from "./generated/memory.ts"

// The caller scopes nodes and seeds to one visible namespace and supplies f32 values.
export type WalkNode = {
  readonly record: MemoryRecord
  readonly strength: number
  readonly connections: ReadonlyMap<string, number>
  readonly causedById?: string
}

const f32 = Math.fround
const damping = f32(0.6)
const minScore = f32(0.05)
const maxExpanded = 30

// @aura-source src/recall.rs:L404-L476
export function graphWalk(
  seeds: readonly Hit[],
  nodes: ReadonlyMap<string, WalkNode>,
  minStrength: number,
): readonly Hit[] {
  const hits = [...seeds]
  const matched = new Set(seeds.map(({ record }) => record.id))
  let frontier = seeds
  let remaining = maxExpanded
  for (let hop = 0; hop < 2 && frontier.length && remaining > 0; hop++) {
    // Finalize IDs only after comparing every path in this hop.
    const best = new Map<string, Hit>()
    for (const parent of frontier) {
      const source = nodes.get(parent.record.id)
      if (!source) continue
      for (const [id, weight] of source.connections) {
        if (matched.has(id)) continue
        const score = f32(f32(parent.score * weight) * damping)
        if (score < minScore || score <= (best.get(id)?.score ?? 0)) continue
        const node = nodes.get(id)
        if (node && node.strength >= minStrength) best.set(id, { record: node.record, score })
      }
    }
    frontier = topHits(Array.from(best.values()), remaining)
    for (const hit of frontier) matched.add(hit.record.id)
    hits.push(...frontier)
    remaining -= frontier.length
  }
  return hits
}

// @aura-source src/recall.rs:L560-L600
// Rust multiplies by 0.9f32.powi(depth), rounding separately from the base score.
const decay = f32(0.9)
const causalFactors = [1, decay, f32(decay * decay)]

export function causalWalk(
  seeds: readonly Hit[],
  nodes: ReadonlyMap<string, WalkNode>,
  minStrength: number,
): readonly Hit[] {
  const hits = [...seeds]
  const matched = new Set(seeds.map(({ record }) => record.id))
  for (const { record, score } of seeds) {
    let parentId = nodes.get(record.id)?.causedById
    const base = f32(score * f32(0.8))
    for (const factor of causalFactors) {
      if (parentId === undefined || matched.has(parentId)) break
      const parent = nodes.get(parentId)
      if (!parent || parent.strength < minStrength) break
      // Immediate insertion also breaks cycles within the current chain.
      matched.add(parentId)
      hits.push({ record: parent.record, score: f32(base * factor) })
      parentId = parent.causedById
    }
  }
  return hits
}
