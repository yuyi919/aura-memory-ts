import { decodeBelief } from "./belief-input.ts"
import type {
  BeliefInput,
  BeliefHypothesis,
  BeliefResolution,
  BeliefState,
  HypothesisEvidence,
} from "./generated/memory.ts"
import { scoreGroup } from "./hypothesis.ts"
import { compareUtf8 } from "./lexical.ts"

type Vertex = {
  row: HypothesisEvidence
  neighbors: Set<Vertex>
  color: boolean | undefined
}

type Partition = {
  groups: HypothesisEvidence[][]
  forceUnresolved: boolean
}

const byId = (a: HypothesisEvidence, b: HypothesisEvidence) => compareUtf8(a.id, b.id)

// @aura-source src/belief.rs:L1764-L1817
function withoutEdges(rows: HypothesisEvidence[], opposing: Set<string>): Partition {
  if (opposing.size) {
    const supporting = rows.filter((row) => !opposing.has(row.id))
    const others = rows.filter((row) => opposing.has(row.id))
    return { groups: supporting.length ? [supporting, others] : [others], forceUnresolved: false }
  }
  if (rows.some((row) => row.conflictMass > row.supportMass))
    return { groups: rows.map((row) => [row]), forceUnresolved: rows.length > 1 }
  return { groups: rows.length ? [rows] : [], forceUnresolved: false }
}

// @aura-source src/belief.rs:L1666-L1743
function colorComponent(start: Vertex, initial: boolean) {
  start.color = initial
  const queue = [start]
  let bipartite = true
  for (const vertex of queue) {
    for (const neighbor of vertex.neighbors) {
      if (neighbor.color === undefined) {
        neighbor.color = !vertex.color
        queue.push(neighbor)
      } else if (neighbor.color === vertex.color) {
        bipartite = false
      }
    }
  }
  return { bipartite, component: queue }
}

// @aura-source src/belief.rs:L1641-L1763
// @aura-issue UP-019 (docs/references/upstream-issues.md#up-019)
function partition({ group, opposingIds, contradictions }: BeliefInput): Partition {
  const rows = group.evidence.toSorted(byId)
  const vertices = new Map<string, Vertex>()
  for (const row of rows) vertices.set(row.id, { row, neighbors: new Set(), color: undefined })
  const opposing = new Set(opposingIds)
  if (opposing.size !== opposingIds.length || opposingIds.some((id) => !vertices.has(id)))
    throw new TypeError("Expected distinct opposing IDs in this group")
  if (!contradictions.length) return withoutEdges(rows, opposing)
  for (const { left, right } of contradictions) {
    const a = vertices.get(left)
    const b = vertices.get(right)
    if (!a || !b || a === b)
      throw new TypeError("Expected distinct contradiction endpoints in this group")
    a.neighbors.add(b)
    b.neighbors.add(a)
  }

  const groups: HypothesisEvidence[][] = []
  const isolates: HypothesisEvidence[] = []
  let components = 0
  let odd = false
  for (const start of vertices.values()) {
    if (!start.neighbors.size) {
      isolates.push(start.row)
      continue
    }
    if (start.color !== undefined) continue
    components++
    const { bipartite, component } = colorComponent(start, opposing.has(start.row.id))
    if (!bipartite) {
      odd = true
      for (const row of component.map((vertex) => vertex.row).sort(byId)) groups.push([row])
    } else {
      const first: HypothesisEvidence[] = []
      const second: HypothesisEvidence[] = []
      for (const vertex of component) (vertex.color ? second : first).push(vertex.row)
      groups.push(first, second)
    }
  }
  for (const row of isolates) groups.push([row])
  return { groups, forceUnresolved: odd || components > 1 || isolates.length > 0 }
}

const f32 = Math.fround

// @aura-source src/belief.rs:L46-L50
// @aura-source src/belief.rs:L456-L524
// @aura-source src/belief.rs:L1578-L1583
function stateFor(
  first: BeliefHypothesis | undefined,
  second: BeliefHypothesis | undefined,
  forced: boolean,
): BeliefState {
  if (!first) return "empty"
  if (!second) return "singleton"
  if (forced) return "unresolved"
  const ratio = f32(first.score / f32(second.score + f32(1e-6)))
  const difference = f32(first.score - second.score)
  return ratio < f32(1.15) && difference < f32(0.1) ? "unresolved" : "resolved"
}

// @aura-source src/belief.rs:L1578-L1583
// @aura-source src/belief.rs:L1641-L1817
// @aura-issue UP-020 (docs/references/upstream-issues.md#up-020)
export function rankHypotheses(hypotheses: readonly BeliefHypothesis[], forceUnresolved: boolean) {
  const [first, second] = hypotheses.toSorted((a, b) => b.score - a.score)
  const state = stateFor(first, second, forceUnresolved || hypotheses.length > 2)
  const winnerId = (state === "singleton" || state === "resolved") && first ? first.id : null
  return { first, state, winnerId }
}

// @aura-source src/belief.rs:L1545-L1583
// @aura-issue UP-020 (docs/references/upstream-issues.md#up-020)
export function resolveBelief(input: BeliefInput): BeliefResolution {
  const belief = decodeBelief(input)
  const { group, previous } = belief
  const { namespace, beliefId, at } = group
  const { groups, forceUnresolved } = partition(belief)
  const hypotheses = groups.map((evidence) => scoreGroup({ ...group, evidence }))
  const { first, state, winnerId } = rankHypotheses(hypotheses, forceUnresolved)
  const stability =
    winnerId === null ? 0 : previous?.winnerId === winnerId ? f32(previous.stability + 1) : 1
  return {
    namespace,
    beliefId,
    at,
    hypotheses,
    state,
    winnerId,
    score: first?.score ?? 0,
    confidence: first?.confidence ?? 0,
    supportMass: hypotheses.reduce((sum, h) => f32(sum + h.supportMass), 0),
    conflictMass: hypotheses.reduce((sum, h) => f32(sum + h.conflictMass), 0),
    stability,
  }
}
