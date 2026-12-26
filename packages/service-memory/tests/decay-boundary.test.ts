import { Effect } from "effect"
import { expect, test } from "vite-plus/test"
import { makeMaintenanceGraph, previewMemoryDecay, type DecayRecord } from "../src/index.ts"

const namespace = "lab"

function row(id: string, strength = 1): DecayRecord {
  return {
    graph: {
      record: { id, namespace, content: "quartz", tags: [id] },
      strength,
      activationCount: 0,
      level: 1,
      sourceType: "recorded",
      connections: [],
      connectionTypes: [],
    },
    pinned: false,
    archiveProtected: false,
    supersededAt: null,
  }
}

test("the whole batch determines removals before any edge is filtered", () => {
  const keep = row("entry")
  const old = {
    ...keep,
    graph: {
      ...keep.graph,
      causedById: "__proto__",
      connections: [
        { id: "__proto__", weight: 1 },
        { id: "missing", weight: 0.05 },
      ],
      connectionTypes: [
        { id: "__proto__", kind: "causal" },
        { id: "orphan", kind: "other" },
      ],
    },
  }
  const drop = row("__proto__", 0.06)
  const graph = makeMaintenanceGraph(namespace, [old.graph, drop.graph], () =>
    Effect.die("no writes"),
  )
  const initial = graph.snapshot()
  for (const records of [
    [old, drop],
    [drop, old],
  ]) {
    const first = previewMemoryDecay(namespace, records)
    expect(first.decayed).toBe(2)
    expect(first.archivedIds).toStrictEqual(["__proto__"])
    const survivor = first.records[0]
    expect(survivor?.graph).toMatchObject({
      causedById: "__proto__",
      connections: [{ id: "missing", weight: Math.fround(Math.fround(0.05) * Math.fround(0.99)) }],
      connectionTypes: [{ id: "orphan", kind: "other" }],
    })
    const next = previewMemoryDecay(namespace, first.records)
    expect(next.records[0]?.graph.connections).toStrictEqual([])
    expect(survivor?.graph.connections).toHaveLength(1)
    expect(records.find((r) => r.graph.record.id === "entry")?.graph.connections).toHaveLength(2)
  }
  expect(graph.snapshot()).toStrictEqual(initial)
})

test("closed history, operator pins and policy protection are independent", () => {
  const closed = row("closed", 0.01)
  const record = { ...closed.graph.record, validUntil: 0 }
  const data = [
    { ...closed, graph: { ...closed.graph, record } },
    { ...row("previous", 0.01), supersededAt: 0 },
    { ...row("protected", 0.01), archiveProtected: true },
    { ...row("pinned", 0.01), pinned: true },
    row("plain", 0.01),
  ]
  const copy = previewMemoryDecay(namespace, data)
  expect(copy.archivedIds).toStrictEqual(["plain"])
  expect(copy.records.map((r) => r.graph.strength)).toStrictEqual([
    ...Array.from({ length: 3 }, () => Math.fround(Math.fround(0.01) * Math.fround(0.8))),
    Math.fround(0.01),
  ])
})

test("a disabled step takes an independent typed snapshot", () => {
  const item = row("item")
  const result = previewMemoryDecay(namespace, [item], false)
  expect(result).toStrictEqual({ decayed: 0, archived: 0, archivedIds: [], records: [item] })
  const projected = result.records[0]
  if (!projected) throw new Error("missing record")
  expect(projected.graph.record).not.toBe(item.graph.record)
  expect(projected.graph.record.tags).not.toBe(item.graph.record.tags)
  expect(projected.graph.connections).not.toBe(item.graph.connections)
  Reflect.set(projected.graph, "strength", 0)
  expect(item.graph.strength).toBe(1)
})

test("reject malformed safety data, aliases, weights and incomplete snapshots even when off", () => {
  const a = row("a")
  const b = row("b")
  const invalid = (...rows: DecayRecord[]) =>
    expect(() => previewMemoryDecay(namespace, rows, false)).toThrow()
  expect(() => Reflect.apply(previewMemoryDecay, undefined, [namespace, [a], "false"])).toThrow()
  const wrongType = { ...a }
  Reflect.set(wrongType, "archiveProtected", "false")
  invalid(wrongType)
  const leak = { ...a, valid_until: 0 }
  invalid(leak)
  invalid(a, a)
  invalid({ ...a, supersededAt: NaN })
  invalid({ ...a, graph: { ...a.graph, record: { ...a.graph.record, namespace: "other" } } })
  invalid({ ...a, graph: { ...a.graph, connections: [{ id: "x", weight: 1.1 }] } })
  invalid({
    ...a,
    graph: {
      ...a.graph,
      connections: [
        { id: "x", weight: 1 },
        { id: "x", weight: 0.2 },
      ],
    },
  })
  invalid(
    { ...a, graph: { ...a.graph, auraId: "x" } },
    { ...b, graph: { ...b.graph, auraId: "x" } },
  )
  expect(() => previewMemoryDecay("   ", [])).toThrow()
  for (const key of ["archiveProtected", "supersededAt", "pinned"]) {
    const damaged = { ...a }
    Reflect.deleteProperty(damaged, key)
    invalid(damaged)
  }
})

test("both modes start with the same f32 graph snapshot", () => {
  const initial = row("item", 0.7)
  const graph = { ...initial.graph, connections: [{ id: "weak", weight: 0.01 }] }
  const snapshot = previewMemoryDecay(namespace, [{ ...initial, graph }], false).records
  expect(snapshot[0]?.graph.strength).toBe(Math.fround(0.7))
  expect(snapshot[0]?.graph.connections).toStrictEqual([{ id: "weak", weight: Math.fround(0.01) }])
  expect(previewMemoryDecay(namespace, snapshot)).toStrictEqual(
    previewMemoryDecay(namespace, [{ ...initial, graph }]),
  )
})

test("graph construction still checks the namespace before the journal writer", () => {
  expect(() => Reflect.apply(makeMaintenanceGraph, undefined, [" ", [], null])).toThrow(
    "invalid namespace",
  )
})
