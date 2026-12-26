import { expect, test } from "vite-plus/test"
import { discoverCrossConnections, type GraphRecord, type ConnectionWindow } from "../src/index.ts"

function point(id: string, out: readonly string[] = [], text = id, strength = 1): GraphRecord {
  return {
    record: { id, namespace: "ops", content: text },
    level: 2,
    strength,
    activationCount: 0,
    sourceType: "recorded",
    connections: out.map((id) => ({ id, weight: 1 })),
    connectionTypes: [],
  }
}
function leads(records: readonly GraphRecord[], config: Partial<ConnectionWindow> = {}) {
  return discoverCrossConnections({ namespace: "ops", records, ...config })
}

test("UP-095 display the actual path when the first link is directed", () => {
  const a = point("a", ["b"]),
    via = point("b", ["c"]),
    c = point("c")
  const graph = [c, via, a]
  const before = JSON.stringify(graph)
  expect(leads(graph)).toStrictEqual([
    { sourceId: "a", viaId: "b", targetId: "c", message: "a → b → c (indirect connection)" },
  ])
  expect(leads([a, point("b", ["c", "a"]), c])[0]?.message).toBe("a ← b → c (indirect connection)")
  expect(
    leads([a, { ...via, connectionTypes: [{ id: "a", kind: "causal" }] }, c])[0]?.message,
  ).toBe("a → b → c (indirect connection)")
  expect(JSON.stringify(graph)).toBe(before)
})

test("UP-094 take ten connected live starting points before resolving dangling edges", () => {
  const decoys = Array.from({ length: 10 }, (_, i) => point("00" + i, ["outside"]))
  const chain = [point("z", ["m"]), point("m", ["y"], "m", 0), point("y")]
  expect(leads([...chain, ...decoys])).toStrictEqual([])
  const less = decoys.slice(1)
  const input = [...chain, ...less, point("000"), point("none", ["y"], "dead", 0)]
  expect(leads(input).map((d) => d.sourceId)).toStrictEqual(["z"])
  expect(leads(input.toReversed())).toStrictEqual(leads(input))
})

test("UP-094 byte ordering applies to every hop and early return keeps the exact prefix", () => {
  const lo = "\ue000",
    hi = "\u{10000}"
  const pairs = (s: string) => [s + hi, s + lo]
  const starts = pairs("s"),
    via = pairs("m"),
    targets = pairs("t")
  const graph = [
    ...starts.map((id) => point(id, via)),
    ...via.map((id) => point(id, targets)),
    ...targets.map((id) => point(id)),
  ]
  const before = JSON.stringify(graph)
  const full = leads(graph, { limit: 20 })
  expect(full.map((d) => [d.sourceId, d.viaId, d.targetId])).toStrictEqual(
    [lo, hi].flatMap((s) =>
      [lo, hi].flatMap((m) => [lo, hi].map((t) => ["s" + s, "m" + m, "t" + t])),
    ),
  )
  expect(leads(graph)).toStrictEqual(full.slice(0, 3))
  const reversed = graph
    .toReversed()
    .map((r) => ({ ...r, connections: r.connections.toReversed() }))
  for (let limit = 0; limit <= 9; limit++)
    expect(leads(reversed, { limit })).toStrictEqual(full.slice(0, limit))
  expect(JSON.stringify(graph)).toBe(before)
})

test("equal snippets do not collapse distinct paths or grant authority to a label", () => {
  const graph = [
    point("a", ["b", "c"], "start"),
    point("b", ["t"], "middle"),
    point("c", ["t"], "middle"),
    point("t"),
  ]
  const found = leads(graph)
  expect(found.map((r) => r.viaId)).toStrictEqual(["b", "c"])
  expect(found[0]?.message).toBe(found[1]?.message)
  expect(leads([point("a", ["b", "c", "t"]), ...graph.slice(1)])).toStrictEqual([])
  expect(leads([point("a", ["a", "b"]), point("b", ["a", "b", "missing"])])).toStrictEqual([])
})

test("truncate at scalar boundaries in bytes, without normalization or ellipsis", () => {
  const a = "😀".repeat(12) + "ab",
    mid = "界".repeat(9) + "e\u0301",
    end = "z".repeat(49)
  const rows = [point("a", ["b"], a + "𐀀"), point("b", ["t"], mid + "x"), point("t", [], end + "é")]
  expect(leads(rows)[0]?.message).toBe(a + " → " + mid + " → " + end + " (indirect connection)")
})

test("only a live origin is required in a caller-authorized historical projection", () => {
  const via = point("via", ["end"], "via", 0)
  const end = point("end", [], "end", 0)
  expect(leads([point("first", ["via"], "first", 0.05), via, end])).toHaveLength(1)
  expect(leads([point("first", ["via"], "first", 0.049), via, end])).toHaveLength(0)
})

test("invalid and unauthorized inputs are rejected even with zero output budget", () => {
  const a = point("a", ["b"]),
    b = point("b")
  for (const invalid of [
    a,
    { ...b, record: { ...b.record, namespace: "other" } },
    point("b", ["c", "c"]),
    point("\0"),
    point("b", [], "\udc00"),
    point("b", [], "bad", NaN),
    { ...b, connections: [{ id: "a", weight: 2 }] },
    { ...b, connectionTypes: [{ id: "a", kind: "\ud800" }] },
  ]) {
    expect(() => leads([a, invalid], { limit: 0 })).toThrow()
  }
  for (const limit of [-1, 0.5, 2 ** 53, Infinity, NaN])
    expect(() => leads([], { limit })).toThrow()
  expect(() => leads([], { namespace: "\0" })).toThrow()
})

test("accessors cannot rewrite the window as it is being read", () => {
  let hits = 0
  function read() {
    hits++
    return "text"
  }
  const a = point("a", ["b"])
  const item = Object.defineProperty({ id: "b", weight: 1 }, "id", { get: read })
  expect(() => leads([{ ...a, connections: [item] }])).toThrow()
  expect(() =>
    leads([{ ...a, record: Object.defineProperty({ ...a.record }, "content", { get: read }) }]),
  ).toThrow()
  expect(() => leads(Object.defineProperty([a], 0, { get: read }))).toThrow()
  expect(() =>
    discoverCrossConnections(
      Object.defineProperty({ namespace: "ops", records: [a] }, "limit", { get: read }),
    ),
  ).toThrow()
  expect(hits).toBe(0)
})

test("only the caller's own limit can cap a connection search", () => {
  const rows = [point("source", ["via"]), point("via", ["target"]), point("target")]
  const saved = Object.getOwnPropertyDescriptor(Object.prototype, "limit")
  let reads = 0
  try {
    Object.defineProperty(Object.prototype, "limit", {
      configurable: true,
      get() {
        reads++
        return 0
      },
    })
    const result = leads(rows)
    expect(result).toHaveLength(1)
  } finally {
    if (saved) Object.defineProperty(Object.prototype, "limit", saved)
    else Reflect.deleteProperty(Object.prototype, "limit")
  }
  expect(reads).toBe(0)
})
