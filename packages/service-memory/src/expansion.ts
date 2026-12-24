// @aura-source src/record.rs:L35-L91
// @aura-source src/record.rs:L214-L252
import { topHits } from "./bm25.ts"
import type { Hit, MemoryRecord } from "./generated/memory.ts"
import { graphWalk, causalWalk, type WalkNode } from "./walk.ts"

/** A trusted snapshot. A connection ID or causal parent always refers to the same namespace. */
export type RecallNode = {
  readonly namespace: string
  readonly id: string
  readonly strength?: number
  readonly connections?: readonly { readonly id: string; readonly weight: number }[]
  readonly causedById?: string
}

export type MultiSignalOptions = {
  readonly nodes?: readonly RecallNode[]
  readonly minStrength?: number
  readonly expandConnections?: boolean
}

function requireArray(value: unknown) {
  if (!Array.isArray(value)) throw new RangeError("invalid recall list")
}

function key(id: string) {
  if (typeof id !== "string" || !/[^\p{White_Space}\s]/u.test(id) || /[\ud800-\udfff]/u.test(id)) {
    throw new RangeError("invalid recall identifier")
  }
  return id
}

function strength(value: number) {
  if (!Number.isFinite(value) || value < 0 || value > 1) throw new RangeError("invalid strength")
  return Math.fround(value)
}

// @aura-source src/record.rs:L506-L509
function connections(edges: RecallNode["connections"] = []) {
  requireArray(edges)
  const weights = new Map<string, number>()
  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i]
    if (!Object.hasOwn(edges, i) || !edge) throw new RangeError("invalid connection")
    const { id, weight } = edge
    if (!Number.isFinite(weight)) throw new RangeError("invalid connection weight")
    weights.set(key(id), Math.fround(Math.min(1, Math.max(0, weight))))
  }
  return weights
}

// @aura-source src/recall.rs:L353-L398
// @aura-source src/recall.rs:L1703-L1716
// Copy trusted metadata once at configuration time. It cannot create a record,
// grant access to one or supply stale content in place of the current read.
export function prepareRecall(options?: MultiSignalOptions) {
  if (options === undefined) return
  const { nodes = [], minStrength = 0, expandConnections = false } = options
  requireArray(nodes)
  if (typeof expandConnections !== "boolean") {
    throw new RangeError("invalid recall configuration")
  }
  const minimum = strength(minStrength)
  type Details = Omit<WalkNode, "record">
  const byNamespace = new Map<string, Map<string, Details>>()
  const defaults: Details = { strength: 1, connections: new Map() }
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]
    if (!Object.hasOwn(nodes, i) || !node) throw new RangeError("invalid recall node")
    const { namespace, id, causedById, strength: value = 1 } = node
    const bucket = byNamespace.get(key(namespace)) ?? new Map<string, Details>()
    if (bucket.has(key(id))) throw new RangeError("duplicate recall node")
    bucket.set(id, {
      strength: strength(value),
      connections: connections(node.connections),
      ...(causedById === undefined ? {} : { causedById: key(causedById) }),
    })
    byNamespace.set(namespace, bucket)
  }
  function metadata({ namespace, id }: MemoryRecord) {
    return byNamespace.get(namespace)?.get(id) ?? defaults
  }
  function eligible(record: MemoryRecord) {
    return metadata(record).strength >= minimum
  }
  function expand(visible: readonly MemoryRecord[], fused: readonly Hit[], limit: number) {
    let graph = fused
    let causal = fused
    if (expandConnections && fused.length) {
      const current = new Map<string, WalkNode>()
      for (const record of visible) current.set(record.id, { record, ...metadata(record) })
      graph = graphWalk(fused, current, minimum)
      causal = causalWalk(graph, current, minimum)
    }
    // @aura-source src/recall.rs:L824-L853
    // Only strength is configured here. Trust is fixed at one.
    const weighted = causal.map(({ record, score }) => ({
      record,
      score: Math.fround(score * metadata(record).strength),
    }))
    return { graph, causal, ranked: topHits(weighted, limit) }
  }
  return { eligible, expand }
}
