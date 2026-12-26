import { expect, test } from "vite-plus/test"
import {
  reviewEpistemicSignals,
  type EpistemicRecord,
  type EpistemicWindow,
  type GraphRecord,
} from "../src/index.ts"

function member(
  id: string,
  tags: readonly string[] = [],
  graph: Partial<GraphRecord> = {},
): EpistemicRecord {
  return {
    row: {
      pinned: false,
      archiveProtected: false,
      supersededAt: null,
      graph: {
        record: { id, namespace: "ops", content: id, tags },
        sourceType: "recorded",
        level: 2,
        activationCount: 10,
        strength: 0.8,
        connections: [],
        connectionTypes: [],
        ...graph,
      },
    },
    confidence: 1,
    volatility: 0,
    supportMass: 0,
    conflictMass: 0,
    semanticType: "decision",
  }
}
function windowOf(...records: EpistemicRecord[]): EpistemicWindow {
  return { namespace: "ops", records }
}
function tied(id: string, peer: string, kind: string, tags: readonly string[] = []) {
  return member(id, tags, {
    connections: [{ id: peer, weight: 0.8 }],
    connectionTypes: [{ id: peer, kind }],
  })
}

test("self links and repeated blank labels cannot become independent evidence", () => {
  const a = tied("a", "a", "causal", [" ", "", " ", "one"])
  const b = tied("b", "b", "conflict", [" ", "", "two"])
  const c = member("c", [" ", "\u2000"], { level: 4 })
  const d = member("d", ["\u2000"], { level: 1 })
  const review = reviewEpistemicSignals(windowOf(d, c, b, a))
  expect(review.report).toStrictEqual({
    updatedRecords: 0,
    volatileRecords: 0,
    totalSupportLinks: 0,
    totalConflictLinks: 0,
  })
  expect(review.records.map((r) => [r.id, r.health])).toStrictEqual([
    ["a", 0.5],
    ["b", 0.5],
    ["c", 0.5],
    ["d", 0.5],
  ])
})

test("a live peer's explicit conflict prevents a durable promotion on both sides", () => {
  const b = tied("b", "a", "contradicts")
  for (const a of [member("a"), tied("a", "b", "associative"), tied("a", "b", "reflective")]) {
    const review = reviewEpistemicSignals(windowOf(a, b))
    expect(review.report).toStrictEqual({
      updatedRecords: 2,
      volatileRecords: 2,
      totalSupportLinks: 0,
      totalConflictLinks: 2,
    })
    expect(review.records.map((r) => [r.supportMass, r.conflictMass, r.health])).toStrictEqual([
      [0, 1, 0],
      [0, 1, 0],
    ])
  }
  const directed = reviewEpistemicSignals(windowOf(member("a"), tied("b", "a", "causal")))
  expect(directed.records.map((r) => r.supportMass)).toStrictEqual([0, 1])
})

test("only an observed confidence change contributes to movement", () => {
  const a = member("a")
  const current = { ...a, previousConfidence: 0 }
  const first = reviewEpistemicSignals(windowOf(current))
  const second = reviewEpistemicSignals(
    windowOf({ ...current, previousConfidence: 1, volatility: first.records[0]?.volatility ?? 0 }),
  )
  expect(first.records[0]?.volatility).toBe(Math.fround(0.3))
  expect(second.records[0]?.volatility).toBe(Math.fround(Math.fround(0.3) * Math.fround(0.7)))
  expect(reviewEpistemicSignals(windowOf(a)).records[0]?.volatility).toBe(0)
  const saturated = reviewEpistemicSignals(
    windowOf({ ...current, conflictMass: 2, supportMass: 1 }),
  )
  expect(saturated.records[0]?.volatility).toBe(Math.fround(0.3))
})

test("scope, identity, Unicode, even inactive rows and every numeric input are checked", () => {
  const a = member("a")
  const outside = member("s", [], {
    record: { ...a.row.graph.record, namespace: "foreign" },
    strength: 0,
  })
  const invalid = [
    windowOf(a, a),
    windowOf(outside),
    windowOf(member("bad\u0000id")),
    windowOf(member("tag", ["\ud800"])),
    windowOf({ ...a, semanticType: "\ud800" }),
    windowOf({
      ...a,
      row: {
        ...a.row,
        pinned: true,
        graph: { ...a.row.graph, record: { ...a.row.graph.record, pinned: false } },
      },
    }),
    windowOf(
      member("x", [], {
        connectionTypes: [
          { id: "a", kind: "x" },
          { id: "a", kind: "duplicate" },
        ],
      }),
    ),
    ...["supportMass", "conflictMass"].flatMap((k) =>
      [-1, 0x100000000, 0.5, NaN, Infinity].map((value) => windowOf({ ...a, [k]: value })),
    ),
    ...["confidence", "previousConfidence", "volatility"].flatMap((k) =>
      [-1, 1.01, NaN, -Infinity, Infinity].map((value) => windowOf({ ...a, [k]: value })),
    ),
  ]
  for (const bad of invalid) expect(() => reviewEpistemicSignals(bad)).toThrow()
})

test("a predecessor getter or nested accessor cannot manufacture volatility", () => {
  let reads = 0
  const getter = {
    get() {
      reads++
      return 0
    },
    enumerable: true,
  }
  const a = member("a")
  for (const bad of [
    windowOf(Object.defineProperty(member("a"), "previousConfidence", getter)),
    windowOf(member("b", Object.defineProperty(["x"], 0, getter))),
    windowOf(
      member("c", [], {
        connectionTypes: [Object.defineProperty({ id: "a", kind: "conflict" }, "id", getter)],
      }),
    ),
    { namespace: "ops", records: Object.defineProperty([a], 0, getter) },
  ])
    expect(() => reviewEpistemicSignals(bad)).toThrow()
  expect(reads).toBe(0)
})

test("the same input is safe to reuse and non-live rows retain their prior signal", () => {
  const x = tied("x", "y", "conflict")
  const y = {
    ...member("y", [], { strength: 0.01 }),
    volatility: 0.75,
    conflictMass: 2,
    supportMass: 3,
    previousConfidence: 0,
  }
  const input = windowOf(y, x)
  const before = JSON.stringify(input)
  const result = reviewEpistemicSignals(input)
  expect(result.report.updatedRecords).toBe(0)
  expect(result.report.totalConflictLinks).toBe(0)
  expect(result.records[1]?.volatility).toBe(0.75)
  expect(result.records[1]?.conflictMass).toBe(2)
  expect(result.records[1]?.supportMass).toBe(3)
  expect(reviewEpistemicSignals(input)).toStrictEqual(result)
  expect(JSON.stringify(input)).toBe(before)
})

test("excessive overlap fails before any incomplete evidence can be used for promotion", () => {
  const records = Array.from({ length: 2049 }, (_, i) => ({
    ...member(String(i), ["shared"]),
    semanticType: String(i),
  }))
  expect(() => reviewEpistemicSignals({ namespace: "ops", records })).toThrow()
})
