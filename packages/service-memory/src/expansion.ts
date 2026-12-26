// @aura-source src/record.rs:L35-L91
// @aura-source src/record.rs:L214-L252
import { topHits } from "./bm25.ts"
import type { Hit, MemoryRecord, RerankEvidence } from "./generated/memory.ts"
import { sourceGuard, type EvidenceOrigin } from "./guard.ts"
import { makeTrustScorer, type TrustEvidence, type TrustSettings } from "./trust.ts"
import { graphWalk, causalWalk, type WalkNode } from "./walk.ts"

// @aura-source src/trust.rs:L299-L346
// @aura-source src/recall.rs:L657-L682
// @aura-source src/credibility.rs:L291-L319
export type RecallProvenance = TrustEvidence &
  EvidenceOrigin & {
    /** Trusted newline-separated consequence provenance. Never accepted on public writes. */
    readonly cuProvenance?: string
  }

/** A trusted snapshot. A connection ID or causal parent always refers to the same namespace. */
export type RecallNode = {
  readonly namespace: string
  readonly id: string
  readonly strength?: number
  readonly connections?: readonly { readonly id: string; readonly weight: number }[]
  readonly causedById?: string
  readonly provenance?: RecallProvenance
}

export type MultiSignalOptions = {
  readonly nodes?: readonly RecallNode[]
  readonly rerank?: RerankEvidence
  readonly minStrength?: number
  readonly expandConnections?: boolean
  readonly trust?: TrustSettings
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

// Read the declared fields once, including non-enumerable ones. Object spread
// alone could silently classify a generated record as first-hand.
const textFields = [
  "source",
  "sourceType",
  "timestamp",
  "createdAt",
  "channel",
  "claimCertainty",
  "cuProvenance",
] as const

function snapshotProvenance(
  value: RecallProvenance | undefined,
  enabled: boolean,
): RecallProvenance {
  if (value === undefined) return {}
  if (!enabled || !value || typeof value !== "object" || Array.isArray(value)) {
    throw new RangeError("provenance requires trusted recall settings")
  }
  const text: Partial<Record<(typeof textFields)[number], string>> = {}
  for (const name of textFields) {
    const field = value[name]
    if (field === undefined) continue
    if (typeof field !== "string" || /[\ud800-\udfff]/u.test(field)) {
      throw new RangeError("invalid provenance text")
    }
    text[name] = field
  }
  const { trustScore, relayedByModel } = value
  if (
    trustScore !== undefined &&
    (!Number.isFinite(trustScore) || trustScore < 0 || trustScore > 1)
  ) {
    throw new RangeError("invalid trust score")
  }
  if (relayedByModel !== undefined && typeof relayedByModel !== "boolean") {
    throw new RangeError("invalid relay status")
  }
  return {
    ...text,
    ...(trustScore === undefined ? {} : { trustScore }),
    ...(relayedByModel === undefined ? {} : { relayedByModel }),
  }
}

// @aura-source src/recall.rs:L353-L398
// @aura-source src/recall.rs:L1703-L1716
// Copy trusted metadata once at configuration time. It cannot create a record,
// grant access to one or supply stale content in place of the current read.
export function configureRecall(
  options: MultiSignalOptions,
  validate?: (evidence: RecallProvenance) => void,
) {
  const { nodes = [], minStrength = 0, expandConnections = false, trust } = options
  requireArray(nodes)
  if (typeof expandConnections !== "boolean") {
    throw new RangeError("invalid recall configuration")
  }
  const minimum = strength(minStrength)
  const scoreTrust = trust === undefined ? undefined : makeTrustScorer(trust)
  type Details = Omit<WalkNode, "record"> & { readonly provenance: RecallProvenance }
  const byNamespace = new Map<string, Map<string, Details>>()
  const defaults: Details = { strength: 1, connections: new Map(), provenance: {} }
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]
    if (!Object.hasOwn(nodes, i) || !node) throw new RangeError("invalid recall node")
    const { namespace, id, causedById, strength: value = 1 } = node
    const bucket = byNamespace.get(key(namespace)) ?? new Map<string, Details>()
    if (bucket.has(key(id))) throw new RangeError("duplicate recall node")
    const provenance = snapshotProvenance(node.provenance, scoreTrust !== undefined)
    validate?.(provenance)
    bucket.set(id, {
      strength: strength(value),
      provenance,
      connections: connections(node.connections),
      ...(causedById === undefined ? {} : { causedById: key(causedById) }),
    })
    byNamespace.set(namespace, bucket)
  }
  function metadata({ namespace, id }: MemoryRecord) {
    return byNamespace.get(namespace)?.get(id) ?? defaults
  }
  return { metadata, minimum, expandConnections, scoreTrust }
}

export function prepareRecall(options?: MultiSignalOptions) {
  return options === undefined ? undefined : makePlan(configureRecall(options))
}

export function makePlan({
  metadata,
  minimum,
  expandConnections,
  scoreTrust,
}: ReturnType<typeof configureRecall>) {
  function eligible(record: MemoryRecord) {
    return metadata(record).strength >= minimum
  }
  const guard = scoreTrust ? sourceGuard((record) => metadata(record).provenance) : undefined
  function expand(
    visible: readonly MemoryRecord[],
    fused: readonly Hit[],
    limit: number,
    nowUnix?: number,
  ) {
    let graph = fused
    let causal = fused
    if (expandConnections && fused.length) {
      const current = new Map<string, WalkNode>()
      for (const record of visible) current.set(record.id, { record, ...metadata(record) })
      graph = graphWalk(fused, current, minimum)
      causal = causalWalk(graph, current, minimum)
    }
    // @aura-source src/recall.rs:L824-L853
    // Follow the ordinary pipeline: round RRF × strength before applying trust.
    // The diagnostic trace instead pre-multiplies strength and trust.
    const weighted = causal.map(({ record, score }) => {
      const { strength, provenance } = metadata(record)
      const scaled = Math.fround(score * strength)
      if (!scoreTrust) return { record, score: scaled }
      if (nowUnix === undefined || !Number.isFinite(nowUnix))
        throw new RangeError("missing recall time")
      return { record, score: Math.fround(scaled * scoreTrust(provenance, nowUnix)) }
    })
    const adjusted = guard ? [...guard.discount(weighted)] : weighted
    return { graph, causal, ranked: topHits(adjusted, limit) }
  }
  return { eligible, expand, guard }
}
