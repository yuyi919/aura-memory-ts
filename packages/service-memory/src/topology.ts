// @aura-source src/topology.rs:L78-L113
import { checkedNodeId, type NodeId } from "./topology-id.ts"

export type TopologyEdge = { readonly target: NodeId; readonly weight: number }
type Neighbors = Map<NodeId, number>

const round = Math.fround

function ascending(a: NodeId, b: NodeId) {
  return a < b ? -1 : a === b ? 0 : 1
}

function pair(a: NodeId, b: NodeId) {
  if (checkedNodeId(a) === checkedNodeId(b))
    throw new RangeError("Expected distinct topology nodes")
}

function nonnegative(value: number, max = Infinity) {
  if (!Number.isFinite(value)) throw new TypeError("Expected a finite edge parameter")
  const result = round(value)
  if (!Number.isFinite(result) || result < 0 || result > max)
    throw new RangeError("Invalid edge parameter")
  return result
}

export class Topology {
  readonly #rows = new Map<NodeId, Neighbors>()

  get nodeCount() {
    return this.#rows.size
  }

  get edgeCount() {
    let count = 0
    for (const neighbors of this.#rows.values()) count += neighbors.size
    return count
  }

  // @aura-source src/topology.rs:L491-L521
  #set(a: NodeId, b: NodeId, weight: number) {
    const row = this.#rows.get(a)
    if (row) row.set(b, weight)
    else this.#rows.set(a, new Map([[b, weight]]))
  }

  #link(a: NodeId, b: NodeId, weight: number) {
    this.#set(a, b, weight)
    this.#set(b, a, weight)
  }

  // @aura-source src/topology.rs:L115-L137
  connectBidirectional(a: NodeId, b: NodeId, weight: number) {
    pair(a, b)
    const value = nonnegative(weight, 1)
    if (!this.#rows.get(a)?.has(b)) this.#link(a, b, value)
  }

  // @aura-source src/topology.rs:L139-L159
  reinforceEdge(a: NodeId, b: NodeId, delta: number) {
    pair(a, b)
    const amount = nonnegative(delta)
    const weight = this.#rows.get(a)?.get(b)
    this.#link(a, b, Math.min(1, weight === undefined ? amount : round(weight + amount)))
  }

  // @aura-source src/topology.rs:L523-L547
  #unlink(a: NodeId, b: NodeId) {
    const row = this.#rows.get(a)
    if (row?.delete(b) && !row.size) this.#rows.delete(a)
  }

  // @aura-source src/topology.rs:L161-L198
  weakenEdge(a: NodeId, b: NodeId, delta: number, pruneBelow: number) {
    pair(a, b)
    const amount = nonnegative(delta)
    const threshold = nonnegative(pruneBelow, 1)
    const weight = this.#rows.get(a)?.get(b)
    if (weight === undefined) return 0
    const result = Math.max(0, round(weight - amount))
    if (result < threshold) {
      this.#unlink(a, b)
      this.#unlink(b, a)
      return 2
    }
    this.#link(a, b, result)
    return 0
  }

  // @aura-source src/topology.rs:L200-L237
  decayEdges(rate: number, pruneBelow: number) {
    const multiplier = nonnegative(rate, 1)
    const threshold = nonnegative(pruneBelow, 1)
    let pruned = 0
    for (const [source, row] of this.#rows) {
      for (const [target, weight] of row) {
        const result = round(weight * multiplier)
        if (result < threshold) {
          row.delete(target)
          pruned++
        } else row.set(target, result)
      }
      if (!row.size) this.#rows.delete(source)
    }
    return pruned
  }

  // @aura-source src/topology.rs:L239-L271
  removeNode(id: NodeId) {
    const row = this.#rows.get(checkedNodeId(id))
    if (!row) return false
    for (const target of row.keys()) this.#unlink(target, id)
    this.#rows.delete(id)
    return true
  }

  // @aura-source src/topology.rs:L273-L338
  sourceIds(): readonly NodeId[] {
    return [...this.#rows.keys()].sort(ascending)
  }

  neighborSet(id: NodeId): readonly NodeId[] {
    const row = this.#rows.get(checkedNodeId(id))
    return row ? [...row.keys()].sort(ascending) : []
  }

  neighborEdges(id: NodeId): readonly TopologyEdge[] {
    const row = this.#rows.get(checkedNodeId(id))
    return row ? Array.from(row, ([target, weight]) => ({ target, weight })) : []
  }

  containsNode(id: NodeId) {
    return this.#rows.has(checkedNodeId(id))
  }

  edgeWeight(a: NodeId, b: NodeId) {
    const row = this.#rows.get(checkedNodeId(a))
    checkedNodeId(b)
    return row?.get(b)
  }

  // @aura-source src/topology.rs:L340-L369
  // @aura-source src/topology.rs:L572-L577
  tanimotoNeighbors(a: NodeId, b: NodeId) {
    const left = this.#rows.get(checkedNodeId(a))
    const right = this.#rows.get(checkedNodeId(b))
    if (!left || !right) return 0
    const [small, large] = left.size <= right.size ? [left, right] : [right, left]
    let intersection = 0
    for (const id of small.keys()) if (large.has(id)) intersection++
    return round(round(intersection) / round(left.size + right.size - intersection))
  }

  // @aura-source src/topology.rs:L371-L406
  // @aura-source src/topology.rs:L579-L585
  // @aura-issue UP-038 (docs/references/upstream-issues.md#up-038)
  weightedNeighborOverlap(a: NodeId, b: NodeId) {
    const left = this.#rows.get(checkedNodeId(a))
    const right = this.#rows.get(checkedNodeId(b))
    if (!left || !right) return 0
    const keys = new Set(left.keys())
    for (const id of right.keys()) keys.add(id)
    let numerator = 0,
      denominator = 0
    for (const id of [...keys].sort(ascending)) {
      const x = left.get(id) ?? 0
      const y = right.get(id) ?? 0
      numerator = round(numerator + Math.min(x, y))
      denominator = round(denominator + Math.max(x, y))
    }
    return denominator > 0 ? round(numerator / denominator) : 0
  }

  // @aura-source src/topology.rs:L408-L487
  // @aura-source src/topology.rs:L549-L570
  mergeNodes(keep: NodeId, remove: NodeId) {
    pair(keep, remove)
    const into = this.#rows.get(keep)
    const from = this.#rows.get(remove)
    if (!into || !from) throw new RangeError("Expected two existing topology nodes")
    into.delete(remove)
    for (const [target, weight] of from) {
      if (target === keep) continue
      this.#unlink(target, remove)
      const current = into.get(target)
      if (current === undefined || weight > current) this.#link(keep, target, weight)
    }
    this.#rows.delete(remove)
    if (!into.size) this.#rows.delete(keep)
  }
}
