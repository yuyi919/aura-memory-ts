import { expect, test } from "vite-plus/test"
import expiry from "../../../fixtures/golden/phase-2/session-expiry.json" with { type: "json" }
import golden from "../../../fixtures/golden/phase-2/session.json" with { type: "json" }
import { SessionTracker } from "../src/session.ts"
import type { GraphEdges } from "../src/association.ts"
import type { RecallSessionStats } from "../src/index.ts"

type Rows = Map<string, Map<string, GraphEdges>>
type Seed = { readonly namespace: string; readonly id: string }
type Edge = {
  readonly from: string
  readonly to: string
  readonly bits: number
  readonly kind: string | null
}

function store(records: readonly Seed[], edges: readonly Edge[] = []) {
  const view = new DataView(new ArrayBuffer(4))
  const buckets: Rows = new Map()
  for (const { namespace, id } of records) {
    const rows = buckets.get(namespace) ?? new Map<string, GraphEdges>()
    const connections = new Map<string, number>()
    const connectionTypes = new Map<string, string>()
    for (const { from, to, bits, kind } of edges) {
      if (id !== from) continue
      view.setUint32(0, bits)
      connections.set(to, view.getFloat32(0))
      if (kind !== null) connectionTypes.set(to, kind)
    }
    rows.set(id, { connections, connectionTypes })
    buckets.set(namespace, rows)
  }
  return buckets
}

// Rust fixture IDs are globally unique. Check every f32 bit and the
// independently retained edge types, even for a full outgoing adjacency.
function snapshot(buckets: Rows) {
  const view = new DataView(new ArrayBuffer(4))
  return Object.fromEntries(
    Array.from(buckets.values()).flatMap((rows) =>
      Array.from(rows, ([id, row]) => {
        const connections = Object.fromEntries(
          Array.from(row.connections, ([to, weight]) => {
            view.setFloat32(0, weight)
            return [to, view.getUint32(0)]
          }),
        )
        return [id, { connections, types: Object.fromEntries(row.connectionTypes) }]
      }),
    ),
  )
}

function stats(result: RecallSessionStats | undefined) {
  return result
    ? { session_records: result.sessionRecords, pairs_strengthened: result.pairsStrengthened }
    : {}
}

test("Rust covers both possible asymmetric directions and the automatic connection limit", () => {
  expect(golden.cases).toHaveLength(18)
  const outcomes = golden.cases.filter((row) => row.name.startsWith("asymmetric-"))
  expect(outcomes).toHaveLength(2)
  expect(outcomes[0]?.expected).not.toStrictEqual(outcomes[1]?.expected)
  expect(
    golden.cases.find((row) => row.name === "session-exceeds-auto-limit")?.input.edges,
  ).toHaveLength(50)
})

test.each(golden.cases)(
  "matches the tracker and edge bits after every end for $name",
  ({ input, expected }) => {
    const { records, edges, session, pages, rounds } = input
    const buckets = store(records, edges)
    const tracker = new SessionTracker(buckets)
    const history = []
    for (let round = 0; round < rounds; round++) {
      for (const page of pages) tracker.track(session, round, page)
      history.push({
        stats: stats(tracker.end(session)),
        again: stats(tracker.end(session)),
        rows: snapshot(buckets),
      })
    }
    expect(history).toStrictEqual(expected)
  },
)

test("cleanup consumes only stale buffers and uses the last activity even for an empty page", () => {
  const page = { namespace: "lab", ids: ["a", "b"] }
  const rows = store(page.ids.map((id) => ({ id, namespace: page.namespace })))
  const tracker = new SessionTracker(rows)
  for (const key of ["first", "last", "refreshed", "other"]) tracker.track(key, 10, page)
  tracker.track("refreshed", 11)
  tracker.track("other", 12)
  const weight = () => rows.get(page.namespace)?.get("a")?.connections.get("b")
  tracker.cleanup(5)
  tracker.cleanup(1810)
  expect(weight()).toBeUndefined()
  tracker.cleanup(1810.001)
  expect(weight()).toBe(Math.fround(0.0975))
  expect(tracker.end("first")).toBeUndefined()
  expect(tracker.end("last")).toBeUndefined()
  tracker.cleanup(1811)
  expect(tracker.end("refreshed")).toStrictEqual({ sessionRecords: 2, pairsStrengthened: 1 })
  tracker.cleanup(1812.001)
  expect(tracker.end("other")).toBeUndefined()
})

test("same IDs in separate scopes never alias, including delimiters and prototype keys", () => {
  const ids = ["one", "two", "__proto__"]
  const buckets = store([
    ...ids.map((id) => ({ id, namespace: "left" })),
    ...ids.slice(0, 2).map((id) => ({ id, namespace: "right" })),
  ])
  const tracker = new SessionTracker(buckets)
  tracker.track("a\u0000b", 100, { namespace: "left", ids })
  tracker.track("a\u0000b", 100, { namespace: "right", ids: ["one", "one"] })
  tracker.track("a", 100, { namespace: "right", ids })
  expect(tracker.end("a\u0000b")).toStrictEqual({ sessionRecords: 4, pairsStrengthened: 3 })
  expect(buckets.get("right")?.get("one")?.connections.size).toBe(0)
  expect(buckets.get("left")?.get("one")?.connectionTypes.get("__proto__")).toBe("coactivation")
  expect(tracker.end("a")).toStrictEqual({ sessionRecords: 3, pairsStrengthened: 1 })
  expect(buckets.get("right")?.get("one")?.connections.size).toBe(1)
})

test.each(expiry.cases)("matches true wall-clock cleanup for $name", ({ input, expected }) => {
  const { namespace, ids, waitSeconds } = input
  const buckets = store(ids.map((id) => ({ id, namespace })))
  const tracker = new SessionTracker(buckets)
  tracker.track("stale", 0, { namespace, ids: ids.slice(0, 2) })
  tracker.track("refreshed", 0, { namespace, ids: ids.slice(1) })
  tracker.cleanup(0)
  const before = snapshot(buckets)
  tracker.track("refreshed", waitSeconds)
  tracker.track("new", waitSeconds, { namespace, ids: ids.slice(0, 1) })
  tracker.cleanup(waitSeconds)
  const after = snapshot(buckets)
  expect({
    before,
    after,
    stale: stats(tracker.end("stale")),
    refreshed: stats(tracker.end("refreshed")),
    fresh: stats(tracker.end("new")),
    final: snapshot(buckets),
  }).toStrictEqual(expected)
})
