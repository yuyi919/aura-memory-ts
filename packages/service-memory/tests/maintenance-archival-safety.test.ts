import { expect, test } from "vite-plus/test"
import {
  previewMaintenanceArchival,
  type ArchivalWindow,
  type ArchivalRecord,
  type GraphRecord,
} from "../src/index.ts"

const now = "2026-02-28T12:00:00Z"
const stale = "2020-01-01T00:00:00Z"
const cache = "web-search-cache"
const todo = "todo-item"
function candidate(
  id: string,
  tags: readonly string[] = [todo],
  graph: Partial<GraphRecord> = {},
): ArchivalRecord {
  return {
    row: {
      graph: {
        record: { namespace: "ops", id, content: id, tags },
        sourceType: "recorded",
        level: 2,
        strength: 1,
        salience: 0.25,
        activationCount: 0,
        connections: [],
        connectionTypes: [],
        ...graph,
      },
      pinned: false,
      archiveProtected: false,
      supersededAt: null,
    },
    createdAt: 1577836800,
    status: "completed",
    completedAt: null,
    timestamp: stale,
    createdAtMetadata: null,
  }
}

function archive(records: readonly ArchivalRecord[], config: Partial<ArchivalWindow> = {}) {
  return previewMaintenanceArchival({ namespace: "ops", at: now, records, ...config })
}

test("UP-092 an old task completed now cannot inherit its creation date as completion", () => {
  const task = candidate("task")
  const active = { ...task, status: "active" }
  expect(archive([active]).missingCompletionIds).toStrictEqual([])
  for (const completedAt of [null, "recent", "2026-02-29T00:00:00Z", "", now]) {
    const entry = { ...task, completedAt }
    expect(archive([entry])).toStrictEqual({
      archived: 0,
      removedIds: [],
      records: [entry],
      missingCompletionIds: completedAt === now ? [] : ["task"],
    })
  }
  expect(archive([{ ...task, completedAt: stale }]).removedIds).toStrictEqual(["task"])
})

test("UP-092 only otherwise eligible terminal tasks are reported, once each in byte order", () => {
  const repeated = [todo, todo, "scheduled-task"]
  const a = candidate("\u{10000}", repeated),
    b = candidate("\ue000", repeated)
  const pinned = { ...a, row: { ...a.row, pinned: true } }
  const all = [
    a,
    b,
    candidate("s", repeated, { salience: 0.7 }),
    candidate("i", [...repeated, "user-profile"]),
    { ...candidate("m"), status: "COMPLETED" },
  ]
  expect(archive(all).missingCompletionIds).toStrictEqual(["\ue000", "\u{10000}"])
  expect(archive([pinned]).missingCompletionIds).toStrictEqual([])
  expect(archive(all, { completedRules: [] }).missingCompletionIds).toStrictEqual([])
})

test("UP-088 explicit identity policy and host archive protection are independent of pinning", () => {
  const a = candidate("a", [cache, "user-profile"])
  const b = candidate("b", [cache, "owner"])
  const c = { ...b, row: { ...b.row, archiveProtected: true } }
  expect(archive([b, a]).removedIds).toStrictEqual(["b"])
  expect(archive([b, a], { identityTags: ["owner"] }).removedIds).toStrictEqual(["a"])
  expect(archive([c, a], { identityTags: [] }).records).toStrictEqual([c])
  const task = { ...candidate("new", [todo, "owner"]), completedAt: stale }
  expect(archive([task], { identityTags: ["owner"] }).records).toStrictEqual([task])
})

test("age and completion are separate reasons, a recent quota is local to one age rule", () => {
  const mixed = { ...candidate("both", [todo, cache]), completedAt: now }
  expect(archive([mixed]).removedIds).toStrictEqual(["both"])
  expect(archive([mixed], { rules: [] }).removedIds).toStrictEqual([])
  const rules = [{ tag: cache, maxAgeDays: 1, keepRecent: 1 }]
  expect(archive([{ ...mixed, completedAt: stale }], { rules }).removedIds).toStrictEqual(["both"])
})

test("duplicates cannot consume two quota slots and removals change later quotas", () => {
  const a = candidate("a", ["A", "B", "B"]),
    b = candidate("b", ["B", "B"]),
    c = candidate("c", ["B"])
  const first = { tag: "A", maxAgeDays: 0, keepRecent: 0 }
  const second = { tag: "B", maxAgeDays: 0, keepRecent: 1 }
  expect(archive([c, b, a], { rules: [first, second] }).removedIds).toStrictEqual(["a", "c"])
  expect(archive([c, b, a], { rules: [second, first] }).removedIds).toStrictEqual(["a", "b", "c"])
  expect(archive([c, b, a], { rules: [{ ...second, keepRecent: 2 }] }).removedIds).toStrictEqual([
    "c",
  ])
})

test("prune only current edges and type-only links to removed IDs, never historical parents", () => {
  const earlier = candidate("z", [cache]),
    late = { ...candidate("y"), completedAt: stale }
  const origin = candidate("x", [], {
    connections: [
      { id: "z", weight: 0.5 },
      { id: "external", weight: 1 },
    ],
    connectionTypes: [
      { id: "y", kind: "causes" },
      { id: "z", kind: "mentions" },
      { id: "outside", kind: "alias" },
    ],
    causedById: "z",
  })
  const input = [earlier, origin, late]
  const before = JSON.stringify(input)
  const result = archive(input)
  expect(result.removedIds).toStrictEqual(["y", "z"])
  const after = result.records[0]?.row.graph
  expect(after?.connections).toStrictEqual([{ id: "external", weight: 1 }])
  expect(after?.connectionTypes).toStrictEqual([{ id: "outside", kind: "alias" }])
  expect(after?.causedById).toBe("z")
  expect(JSON.stringify(input)).toBe(before)
  expect(archive(result.records)).toStrictEqual({ ...result, archived: 0, removedIds: [] })
})

test("UP-093 reject unsupported cutoffs even without matched records", () => {
  for (const maxAgeDays of [0xffffffff, 0x100000000, -1, 0.5, Infinity, NaN]) {
    expect(() => archive([], { rules: [{ tag: cache, keepRecent: 0, maxAgeDays }] })).toThrow()
    expect(() => archive([], { completedRules: [{ tag: todo, maxAgeDays }] })).toThrow()
  }
  expect(() =>
    archive([], { rules: [{ tag: cache, maxAgeDays: 0, keepRecent: 2 ** 53 }] }),
  ).toThrow()
})

test("a single untrusted row or clock invalidates the entire plan", () => {
  const good = candidate("good", [cache])
  const x = candidate("x")
  const { salience: _, ...missing } = x.row.graph
  for (const bad of [
    good,
    candidate("a\0b"),
    candidate("\ud800"),
    candidate("z", ["\ud800"]),
    { ...x, createdAt: Infinity },
    { ...x, status: "\ud800" },
    { ...x, timestamp: "\udfff" },
    { ...x, completedAt: "\ud800" },
    { ...x, createdAtMetadata: "\udc00" },
    candidate("x", [], { record: { ...x.row.graph.record, namespace: "other" } }),
    candidate("x", [], { record: { ...x.row.graph.record, pinned: true } }),
    { ...x, row: { ...x.row, graph: missing } },
    ...[NaN, Infinity, 1 + Number.EPSILON, -Number.MIN_VALUE].map((salience) =>
      candidate("x", [], { salience }),
    ),
  ]) {
    expect(() => archive([good, bad])).toThrow()
  }
  for (const config of [
    { at: "invalid" },
    { at: "2023-02-29T00:00:00Z" },
    { namespace: "\0" },
    { identityTags: [" "] },
    { rules: [{ tag: "\udfff", maxAgeDays: 1, keepRecent: 3 }] },
    { completedRules: [{ tag: "", maxAgeDays: 0 }] },
  ])
    expect(() => archive([], config)).toThrow()
  expect(archive([good]).archived).toBe(1)
})

test("capture only own data, no ambient policy, clock or graph accessors", () => {
  const old = candidate("old", [cache])
  let hits = 0
  const read = () => {
    hits++
    return 0
  }
  const graph = Object.defineProperty({ ...old.row.graph }, "salience", { get: read })
  const rule = Object.defineProperty({ tag: cache, maxAgeDays: 0, keepRecent: 0 }, "keepRecent", {
    get: read,
  })
  expect(() => archive([{ ...old, row: { ...old.row, graph } }])).toThrow()
  expect(() => archive([Object.defineProperty({ ...old }, "completedAt", { get: read })])).toThrow()
  expect(() => archive([old], { rules: [rule] })).toThrow()
  expect(() =>
    archive([old], { identityTags: Object.defineProperty(["x"], 0, { get: read }) }),
  ).toThrow()
  expect(hits).toBe(0)
  const task = candidate("unrelated", ["ordinary"])
  const id = candidate("profile", ["user-profile", cache])
  const keys = ["rules", "completedRules", "identityTags"] as const
  const saved = keys.map((key) => Object.getOwnPropertyDescriptor(Object.prototype, key))
  try {
    for (const key of keys)
      Object.defineProperty(Object.prototype, key, {
        configurable: true,
        value: key === "identityTags" ? [] : [{ tag: "ordinary", maxAgeDays: 0, keepRecent: 0 }],
      })
    expect(archive([task, id, old]).removedIds).toStrictEqual(["old"])
  } finally {
    for (const [i, key] of keys.entries()) {
      const original = saved[i]
      if (original) Object.defineProperty(Object.prototype, key, original)
      else Reflect.deleteProperty(Object.prototype, key)
    }
  }
})

test("all ten default age policies keep their own newest records and use a strict deadline", () => {
  const groups = [
    [cache, "2026-02-27", 0],
    ["autonomous-outcome", "2026-02-21", 50],
    ["session-summary", "2026-02-14", 20],
    ["proactive-session", "2026-02-21", 20],
    ["action-plan", "2026-02-14", 10],
    ["session-reflection", "2026-01-29", 50],
    ["research-finding", "2026-01-29", 100],
    ["consolidated-meta", "2025-11-30", 200],
    ["research-project", "2025-11-30", 50],
    ["feedback-signal", "2026-02-14", 50],
  ] as const
  const deadlines: ArchivalRecord[] = [],
    quotas: ArchivalRecord[] = []
  const removed: string[] = []
  for (const [tag, date, count] of groups) {
    const before = date + "T11:59:59.999999999Z"
    const sample = candidate(tag, [tag])
    for (let i = 0; i <= count; i++) {
      deadlines.push({ ...candidate(tag + "-" + i, [tag]), timestamp: date + "T12:00:00Z" })
      if (i < count) quotas.push({ ...candidate(tag + "-" + i, [tag]), timestamp: before })
    }
    deadlines.push({ ...sample, timestamp: before })
    quotas.push(sample)
    removed.push(tag)
  }
  expect(archive(deadlines).removedIds).toStrictEqual(removed.sort())
  expect(archive(quotas).removedIds).toStrictEqual(removed)
})

test("completed clocks need a real instant and the thirty-day deadline is open", () => {
  for (const tag of [todo, "scheduled-task"]) {
    const ts = { ...candidate("a", [tag]), status: "cancelled" }
    const until = "2026-01-30T01:00:00+13:00"
    expect(archive([{ ...ts, completedAt: until }]).archived).toBe(0)
    expect(archive([{ ...ts, completedAt: "2026-01-29T11:59:59.999999999Z" }]).archived).toBe(1)
  }
})
