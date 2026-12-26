import { Schema } from "effect"
import { captureFields, validId } from "./belief-input.ts"
import { maxEdgesPerNamespace } from "./causal-evidence.ts"
import { captureCausalRecord, causalWindowSeconds, indexCausalRecords } from "./causal-score.ts"
import {
  CausalWindow,
  type CausalEdge,
  type CausalExtraction,
  type CausalLinks,
  type CausalRecord,
} from "./generated/memory.ts"
import { compareUtf8 } from "./lexical.ts"
import { textOf } from "./semantic-words.ts"
import { nodeIdFor } from "./topology-id.ts"
import { Topology } from "./topology.ts"

const decode = Schema.decodeUnknownSync(CausalWindow, { onExcessProperty: "error" })
export type CausalTopology = { readonly namespace: string; readonly graph: Topology }

type Row = {
  readonly owner: CausalRecord
  readonly parent: CausalRecord | undefined
  readonly causal: ReadonlySet<CausalRecord>
  readonly weights: ReadonlyMap<string, number>
}

// @aura-source src/causal.rs:L805-L835
function captureLinks(value: unknown) {
  const row = captureFields(value, {
    optional: ["causedById"],
    lists: ["connections", "connectionTypes"],
  })
  for (const key of ["connections", "connectionTypes"]) {
    const items = row[key]
    if (!Array.isArray(items)) throw new TypeError("Expected relation data")
    row[key] = items.map((item: unknown) => captureFields(item))
  }
  return row
}

function indexLinks(
  namespace: string,
  records: ReadonlyMap<string, CausalRecord>,
  input: readonly CausalLinks[],
) {
  const rows = new Map<string, Row>()
  for (const row of input) {
    const owner = records.get(row.recordId)
    if (!owner || row.namespace !== namespace || rows.has(row.recordId))
      throw new TypeError("Invalid causal link source")
    const endpoint = (id: string) => {
      const record = records.get(id)
      if (!record || record === owner) throw new TypeError("Invalid causal link target")
      return record
    }
    const parent =
      Object.hasOwn(row, "causedById") && row.causedById !== undefined
        ? endpoint(row.causedById)
        : undefined
    const weights = new Map<string, number>()
    for (const { id, weight } of row.connections) {
      if (!validId(id) || weights.has(id) || weight < 0 || weight > 1)
        throw new TypeError("Invalid causal connection")
      weights.set(id, Math.fround(weight))
    }
    const typed = new Set<string>()
    const causal = new Set<CausalRecord>()
    for (const { id, kind } of row.connectionTypes) {
      if (!validId(id) || typed.has(id)) throw new TypeError("Invalid causal connection type")
      typed.add(id)
      if (textOf(kind) === "causal") causal.add(endpoint(id))
    }
    rows.set(owner.id, { owner, parent, weights, causal })
  }
  return rows
}

// @aura-source src/causal.rs:L514-L531
// @aura-source src/causal.rs:L851-L864
function scopedWeights(namespace: string, topology?: CausalTopology) {
  if (topology === undefined) return () => undefined
  const { namespace: scope, graph } = captureFields(topology)
  if (scope !== namespace || !(graph instanceof Topology))
    throw new TypeError("Invalid causal topology")
  const owners = new Map<bigint, string>()
  const ids = new Map<string, bigint>()
  function key(id: string) {
    const cached = ids.get(id)
    if (cached !== undefined) return cached
    const hash = nodeIdFor(id)
    const owner = owners.get(hash)
    if (owner !== undefined && owner !== id) throw new TypeError("Ambiguous topology node")
    owners.set(hash, id)
    ids.set(id, hash)
    return hash
  }
  return (from: string, to: string) => Topology.prototype.edgeWeight.call(graph, key(from), key(to))
}

// @aura-source src/causal.rs:L386-L400
function edge(cause: CausalRecord, effect: CausalRecord, weight?: number): CausalEdge {
  return {
    support: { causeId: cause.id, effectId: effect.id, explicit: weight !== undefined },
    timeGap: effect.createdAt - cause.createdAt,
    eventTime: effect.createdAt,
    weight: weight ?? 0,
  }
}

// @aura-source src/causal.rs:L805-L882
// @aura-issue UP-047 (docs/references/upstream-issues.md#up-047)
function explicitEdges(
  rows: ReadonlyMap<string, Row>,
  learned: (from: string, to: string) => number | undefined,
) {
  const edges: CausalEdge[] = []
  // @aura-issue UP-046 (docs/references/upstream-issues.md#up-046)
  const linked = new Map<string, Set<string>>()
  const connected = (a: string, b: string) => linked.get(a)?.has(b) || linked.get(b)?.has(a)
  function add(cause: CausalRecord, effect: CausalRecord, weight: number | undefined) {
    if (edges.length >= maxEdgesPerNamespace)
      throw new RangeError("Explicit causal edges exceed the namespace budget")
    const outgoing = linked.get(cause.id) ?? new Set<string>()
    outgoing.add(effect.id)
    linked.set(cause.id, outgoing)
    edges.push(edge(cause, effect, learned(cause.id, effect.id) ?? weight ?? 0.5))
  }
  for (const { owner, parent, weights } of rows.values()) {
    if (parent) add(parent, owner, weights.get(parent.id))
  }
  // @aura-issue UP-048 (docs/references/upstream-issues.md#up-048)
  function typedWeight(a: CausalRecord, b: CausalRecord) {
    const row = rows.get(a.id)
    return row?.causal.has(b) ? row.weights.get(b.id) : undefined
  }
  let ambiguousPairs = 0
  for (const { owner, causal } of rows.values()) {
    for (const peer of causal) {
      if (connected(owner.id, peer.id)) continue
      if (owner.createdAt === peer.createdAt) {
        if (!rows.get(peer.id)?.causal.has(owner) || compareUtf8(owner.id, peer.id) < 0)
          ambiguousPairs++
        continue
      }
      const [cause, effect] = owner.createdAt < peer.createdAt ? [owner, peer] : [peer, owner]
      add(cause, effect, typedWeight(effect, cause) ?? typedWeight(cause, effect))
    }
  }
  return { edges, connected, ambiguousPairs }
}

// @aura-source src/causal.rs:L52-L57
// @aura-source src/causal.rs:L226-L232
// @aura-source src/causal.rs:L402-L412
// @aura-source src/causal.rs:L884-L962
// @aura-issue UP-045 (docs/references/upstream-issues.md#up-045)
function extract(
  namespace: string,
  records: ReadonlyMap<string, CausalRecord>,
  rows: ReadonlyMap<string, Row>,
  topology?: CausalTopology,
): CausalExtraction {
  const { edges, connected, ambiguousPairs } = explicitEdges(
    rows,
    scopedWeights(namespace, topology),
  )
  const explicitCount = edges.length
  const ordered = [...records.values()].sort(
    (a, b) => a.createdAt - b.createdAt || compareUtf8(a.id, b.id),
  )
  let pairsConsidered = 0,
    pairsSkippedByBudget = 0,
    omittedTemporalEdges = 0
  for (const [i, cause] of ordered.entries()) {
    for (let j = i + 1; j < ordered.length; j++) {
      if (j - i > 16) {
        pairsSkippedByBudget += ordered.length - j
        break
      }
      const effect = ordered[j]
      if (!effect) throw new TypeError("Missing temporal successor")
      pairsConsidered++
      const gap = effect.createdAt - cause.createdAt
      if (gap > causalWindowSeconds) break
      if (gap <= 0 || connected(cause.id, effect.id)) continue
      if (edges.length >= maxEdgesPerNamespace) omittedTemporalEdges++
      else edges.push(edge(cause, effect))
    }
  }
  if (!Number.isSafeInteger(pairsSkippedByBudget)) throw new RangeError("Successor count overflow")
  edges.sort(
    ({ support: a }, { support: b }) =>
      compareUtf8(a.causeId, b.causeId) || compareUtf8(a.effectId, b.effectId),
  )
  return {
    namespace,
    edges,
    explicitCount,
    temporalCount: edges.length - explicitCount,
    pairsConsidered,
    pairsSkippedByBudget,
    omittedTemporalEdges,
    ambiguousPairs,
  }
}

export function readCausalWindow(input: unknown, topology?: CausalTopology) {
  const fields = captureFields(input, { lists: ["records", "links"] })
  if (!Array.isArray(fields.records) || !Array.isArray(fields.links))
    throw new TypeError("Invalid causal window")
  fields.records = fields.records.map(captureCausalRecord)
  fields.links = fields.links.map(captureLinks)
  const group = decode(fields)
  const { namespace } = group
  const records = indexCausalRecords(namespace, group.records)
  const rows = indexLinks(namespace, records, group.links)
  return { records, extraction: extract(namespace, records, rows, topology) }
}

export function extractCausalEdges(
  input: CausalWindow,
  topology?: CausalTopology,
): CausalExtraction {
  return readCausalWindow(input, topology).extraction
}
