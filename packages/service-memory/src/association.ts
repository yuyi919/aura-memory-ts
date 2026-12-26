// @aura-source src/graph.rs:L14-L14
// @aura-source src/graph.rs:L161-L226
import type { MemoryRecord } from "./generated/memory.ts"

export type GraphEdges = {
  readonly connections: ReadonlyMap<string, number>
  readonly connectionTypes: ReadonlyMap<string, string>
}

type Posting = { size: number; readonly scopes: Map<string, Set<string>> }
type Key = Pick<MemoryRecord, "namespace" | "id">
export const maxConnections = 50
const f32 = Math.fround

// @aura-source src/aura.rs:L1934-L1943
// The population is global within the store. Only enumerate neighbors from
// the target namespace, even when another scope reuses the same string ID.
export class TagPostings {
  readonly #tags = new Map<string, Posting>()

  add(tag: string, { namespace, id }: Key) {
    const posting = this.#tags.get(tag) ?? { size: 0, scopes: new Map<string, Set<string>>() }
    const ids = posting.scopes.get(namespace) ?? new Set<string>()
    if (ids.has(id)) return
    ids.add(id)
    posting.size++
    posting.scopes.set(namespace, ids)
    this.#tags.set(tag, posting)
  }

  // @aura-source src/graph.rs:L178-L197
  // @aura-issue UP-007 (docs/references/upstream-issues.md#up-007)
  candidates(
    { namespace, id, tags = [] }: Pick<MemoryRecord, "namespace" | "id" | "tags">,
    total: number,
  ) {
    const counts = new Map<string, number>()
    for (const tag of tags) {
      const posting = this.#tags.get(tag)
      if (!posting) continue
      if (total >= 20 && f32(posting.size) > f32(0.5 * f32(total))) continue
      const ids = posting.scopes.get(namespace)
      if (!ids) continue
      // Each occurrence on the incoming record counts, including duplicates.
      for (const target of ids) {
        if (target !== id) counts.set(target, (counts.get(target) ?? 0) + 1)
      }
    }
    return counts
  }
}

// @aura-source src/graph.rs:L199-L226
// @aura-source src/record.rs:L505-L517
// The caller supplies the same-scope bucket. A full peer cannot receive the
// reverse edge. Rust still counts this candidate and writes the forward edge.
export function autoConnect<Row extends GraphEdges>(
  id: string,
  initial: GraphEdges,
  candidates: ReadonlyMap<string, number>,
  bucket: Map<string, Row>,
) {
  let connected = 0
  if (!candidates.size) return { connected, links: initial }
  const connections = new Map(initial.connections)
  const connectionTypes = new Map(initial.connectionTypes)
  for (const [target, count] of candidates) {
    if (connections.size >= maxConnections) break
    const weight = Math.min(f32(0.8), f32(f32(0.2) + f32(f32(0.15) * f32(count))))
    connections.set(target, weight)
    connectionTypes.set(target, "associative")
    const peer = bucket.get(target)
    if (peer && peer.connections.size < maxConnections) {
      bucket.set(target, {
        ...peer,
        connections: new Map(peer.connections).set(id, weight),
        connectionTypes: new Map(peer.connectionTypes).set(id, "associative"),
      })
    }
    connected++
  }
  return { connected, links: { connections, connectionTypes } }
}

// @aura-source src/aura.rs:L1934-L1974
/** One index per store. Call exactly once on a successful insert. */
export class TagAssociations {
  readonly #postings = new TagPostings()
  #total = 0

  insert<Row extends GraphEdges>(
    record: MemoryRecord,
    initial: GraphEdges,
    bucket: Map<string, Row>,
  ): GraphEdges {
    for (const tag of record.tags ?? []) this.#postings.add(tag, record)
    // Membership already includes the incoming record. The denominator does not.
    const candidates = this.#postings.candidates(record, this.#total)
    const { links } = autoConnect(record.id, initial, candidates, bucket)
    this.#total++
    return links
  }
}
