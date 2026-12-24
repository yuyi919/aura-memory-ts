// @aura-source src/graph.rs:L14-L159
import { boostConnection } from "./activation.ts"
import type { RecallSessionStats } from "./generated/memory.ts"

// @aura-source src/graph.rs:L407-L412
export function sessionSeconds(ms: number) {
  // Duration::as_secs_f64 adds the fractional part to whole seconds.
  // Dividing total milliseconds by 1000 can differ by one binary64 unit.
  const part = ms % 1000
  return (ms - part) / 1000 + part / 1000
}

export type SessionEdges = {
  readonly connections: ReadonlyMap<string, number>
  readonly connectionTypes: ReadonlyMap<string, string>
}

type SessionBuffer = {
  readonly startedAt: number
  lastActivity: number
  readonly groups: Map<string, Set<string>>
}

type Page = { readonly namespace: string; readonly ids: Iterable<string> }

// @aura-source src/graph.rs:L83-L141
// Upstream IDs are globally unique. Here the same string may identify two
// records in separate namespaces. Only pair IDs inside a single bucket.
function strengthen<Row extends SessionEdges>(bucket: Map<string, Row>, ids: Set<string>) {
  const patch = new Map<
    string,
    {
      row: Row
      connections: Map<string, number>
      connectionTypes: Map<string, string>
    }
  >()
  let pairs = 0
  for (const id of ids) {
    const row = bucket.get(id)
    if (!row) continue
    const connections = new Map(row.connections)
    const connectionTypes = new Map(row.connectionTypes)
    // Rust's HashSet can visit either endpoint first. Use the first activation
    // for asymmetric input, preserving any type already assigned per direction.
    for (const [otherId, other] of patch) {
      const weight = boostConnection(other.connections.get(id) ?? 0)
      other.connections.set(id, weight)
      connections.set(otherId, weight)
      if (!other.connectionTypes.has(id)) other.connectionTypes.set(id, "coactivation")
      if (!connectionTypes.has(otherId)) connectionTypes.set(otherId, "coactivation")
      pairs++
    }
    patch.set(id, { row, connections, connectionTypes })
  }
  if (pairs) {
    for (const [id, { row, connections, connectionTypes }] of patch) {
      bucket.set(id, { ...row, connections, connectionTypes })
    }
  }
  return pairs
}

/** One tracker per private store. Its caller serializes these synchronous commits. */
export class SessionTracker<Row extends SessionEdges> {
  readonly #sessions = new Map<string, SessionBuffer>()
  readonly #records: Map<string, Map<string, Row>>

  constructor(records: Map<string, Map<string, Row>>) {
    this.#records = records
  }

  // @aura-source src/graph.rs:L56-L68
  track(session: string, now: number, page?: Page) {
    const buffer = this.#sessions.get(session) ?? {
      startedAt: now,
      lastActivity: now,
      groups: new Map<string, Set<string>>(),
    }
    if (page) {
      const ids = buffer.groups.get(page.namespace) ?? new Set<string>()
      for (const id of page.ids) ids.add(id)
      buffer.groups.set(page.namespace, ids)
    }
    buffer.lastActivity = now
    this.#sessions.set(session, buffer)
  }

  // @aura-source src/graph.rs:L71-L81
  end(session: string): RecallSessionStats | undefined {
    const buffer = this.#sessions.get(session)
    if (!buffer) return undefined
    this.#sessions.delete(session)
    let pairsStrengthened = 0
    let sessionRecords = 0
    for (const [namespace, ids] of buffer.groups) {
      sessionRecords += ids.size
      const bucket = this.#records.get(namespace)
      if (bucket && ids.size > 1) pairsStrengthened += strengthen(bucket, ids)
    }
    return { pairsStrengthened, sessionRecords }
  }

  // @aura-source src/graph.rs:L144-L158
  cleanup(now: number) {
    for (const [session, buffer] of this.#sessions) {
      // Compare the rounded seconds exactly as in Rust, even when the host
      // supplied timestamps an integer 1,800,000 ms apart.
      if (now - buffer.lastActivity > 1800) this.end(session)
    }
  }
}
