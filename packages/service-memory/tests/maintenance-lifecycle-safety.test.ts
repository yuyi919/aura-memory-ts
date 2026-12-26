import { expect, test } from "vite-plus/test"
import {
  previewMaintenanceLifecycle,
  previewMemoryDecay,
  type EpistemicRecord,
  type LifecycleWindow,
  type GraphRecord,
} from "../src/index.ts"

function evidence(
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
        record: { id, content: id, namespace: "ops", tags },
        level: 2,
        activationCount: 20,
        strength: 1,
        sourceType: "recorded",
        connections: [],
        connectionTypes: [],
        ...graph,
      },
    },
    semanticType: "fact",
    confidence: 1,
    volatility: 0,
    supportMass: 0,
    conflictMass: 0,
  }
}
function lifecycle(
  records: readonly EpistemicRecord[],
  options: Partial<LifecycleWindow> = {},
): LifecycleWindow {
  return { namespace: "ops", cycle: "10", records, ...options }
}

test("identity tags protect weak rows through both decay and reflection without forging a pin", () => {
  for (const [tag, overrides] of [
    ["identity", {}],
    ["user-profile", {}],
    ["home", { identityTags: ["home"] }],
  ] as const) {
    for (const decayEnabled of [true, false]) {
      const item = evidence("p", [tag], { level: 1, strength: 0.01 })
      const result = previewMaintenanceLifecycle(lifecycle([item], { decayEnabled, ...overrides }))
      expect(result.removedIds).toStrictEqual([])
      expect(result.records[0]?.row.graph.strength).toBe(Math.fround(0.01))
      expect(result.records[0]?.row.pinned).toBe(false)
      expect(result.records[0]?.row.archiveProtected).toBe(false)
    }
  }
})

test("a transient record cannot immediately undo its own identity correction", () => {
  const item = evidence("p", ["cache", "consequence-support"], { level: 4 })
  const result = previewMaintenanceLifecycle(lifecycle([item]))
  expect(result.levelFix).toStrictEqual({ totalIdentity: 1, kept: 0, downgraded: 1 })
  expect(result.reflect.blockedNonIdentity).toBe(1)
  expect(result.records[0]?.row.graph.level).toBe(3)
  const later = previewMaintenanceLifecycle(
    lifecycle(result.records, { cycle: "11", decayEnabled: false }),
  )
  expect(later.levelFix).toBe(null)
  expect(later.reflect.blockedNonIdentity).toBe(1)
  expect(later.records[0]?.row.graph.level).toBe(3)
})

test("pins and explicit identity tags outrank downgrade rules", () => {
  const x = evidence("x", ["cache"], { level: 4, activationCount: 0, strength: 0.01 })
  const y = evidence("y", ["cache", "identity"], { level: 4, activationCount: 0, strength: 0.01 })
  const pinned = { ...x, row: { ...x.row, pinned: true } }
  const result = previewMaintenanceLifecycle(lifecycle([y, pinned]))
  expect(result.levelFix).toStrictEqual({ totalIdentity: 2, kept: 2, downgraded: 0 })
  expect(result.records.map((x) => [x.row.graph.level, x.row.pinned])).toStrictEqual([
    [4, true],
    [4, false],
  ])
})

test("only this cycle's removed endpoints disappear, including unpaired labels", () => {
  const d = evidence("gone", [], { strength: 0.01 })
  for (const decayEnabled of [true, false]) {
    const survivor = evidence("kept", [], {
      causedById: "gone",
      connections: [
        { id: "gone", weight: 1 },
        { id: "unseen", weight: 0.7 },
      ],
      connectionTypes: [
        { id: "gone", kind: "causal" },
        { id: "unseen", kind: "causal" },
      ],
    })
    const single = evidence("lone", [], { connectionTypes: [{ id: "gone", kind: "associative" }] })
    const result = previewMaintenanceLifecycle(lifecycle([d, single, survivor], { decayEnabled }))
    expect(result.removedIds).toStrictEqual(["gone"])
    expect(result.decay.archived).toBe(Number(decayEnabled))
    expect(result.reflect.archived).toBe(Number(!decayEnabled))
    const graph = result.records[0]?.row.graph
    expect(graph?.connections.map((x) => x.id)).toStrictEqual(["unseen"])
    expect(graph?.connectionTypes.map((x) => x.id)).toStrictEqual(["unseen"])
    expect(graph?.causedById).toBe("gone")
    expect(result.records[1]?.row.graph.connectionTypes).toStrictEqual([])
  }
})

test("inherited tag, validity and alias values cannot affect removal or identity", () => {
  const entry = evidence("weak", [], {
    level: 1,
    strength: 0.01,
    record: { namespace: "ops", id: "weak", content: "text" },
  })
  const input = lifecycle([entry])
  for (const [key, value] of Object.entries({
    tags: ["identity"],
    validFrom: 2,
    validUntil: 4,
    auraId: "alias",
    causedById: "ghost",
    salience: 1,
    identityTags: ["x"],
    decayEnabled: false,
  })) {
    let reads = 0
    expect(Object.hasOwn(Object.prototype, key)).toBe(false)
    let result
    try {
      Object.defineProperty(Object.prototype, key, {
        get() {
          reads++
          return value
        },
        configurable: true,
      })
      result = previewMaintenanceLifecycle(input)
    } finally {
      Reflect.deleteProperty(Object.prototype, key)
    }
    expect(reads).toBe(0)
    expect(result.removedIds).toStrictEqual(["weak"])
  }
})

test("an exact u64 cycle cannot be rounded, wrapped or divided by zero", () => {
  const run = (cycle: string, levelFixInterval: string) =>
    previewMaintenanceLifecycle(lifecycle([], { cycle, levelFixInterval }))
  expect(run("18446744073709551615", "3").levelFix?.kept).toBe(0)
  expect(run("18446744073709551615", "2").levelFix).toBe(null)
  expect(run("0", "18446744073709551615").levelFix?.kept).toBe(0)
  for (const s of ["", "-1", " 1", "01", "+1", "1e1", "1\n", "18446744073709551616"]) {
    expect(() => run(s, "1")).toThrow()
    expect(() => run("1", s)).toThrow()
  }
  expect(() => run("0", "0")).toThrow()
  expect(() => run("1", "0")).toThrow()
})

test("bad data cannot be discarded by decay before validation or invoke a getter", () => {
  const x = evidence("stale", [], { strength: 0.01 })
  let reads = 0
  const getter = {
    get() {
      reads++
      return true
    },
    enumerable: true,
  }
  for (const data of [
    lifecycle([x, x]),
    lifecycle([x], { namespace: "other" }),
    lifecycle([{ ...x, volatility: NaN }]),
    lifecycle([{ ...x, previousConfidence: Infinity }]),
    lifecycle([{ ...x, semanticType: "\ud800" }]),
    lifecycle([x], { identityTags: [" "] }),
    lifecycle([x], { nonIdentityTags: ["\udfff"] }),
    lifecycle([x], { identityTags: Object.defineProperty(["hidden"], 0, getter) }),
    Object.defineProperty(lifecycle([x]), "reflectEnabled", getter),
    lifecycle([Object.defineProperty({ ...x }, "row", getter)]),
  ])
    expect(() => previewMaintenanceLifecycle(data)).toThrow()
  expect(reads).toBe(0)
})

test("each pass consumes one previous confidence without mutating its input", () => {
  const x = { ...evidence("a", [], { activationCount: -0 }), previousConfidence: 0 }
  const input = lifecycle([x], { decayEnabled: false, reflectEnabled: false })
  const before = JSON.stringify(input)
  const first = previewMaintenanceLifecycle(input)
  expect(first.records[0]?.row.graph.activationCount).toBe(0)
  expect(first.records[0]?.volatility).toBe(Math.fround(0.3))
  expect(Object.hasOwn(first.records[0] ?? {}, "previousConfidence")).toBe(false)
  const second = previewMaintenanceLifecycle({ ...input, records: first.records })
  expect(second.records[0]?.volatility).toBe(Math.fround(Math.fround(0.3) * Math.fround(0.7)))
  expect(JSON.stringify(input)).toBe(before)
})

test("a one-sided conflict blocks both durable promotions in the same pass", () => {
  const a = evidence("a")
  const b = evidence("b", [], {
    connections: [{ id: "a", weight: 1 }],
    connectionTypes: [{ id: "a", kind: "conflict" }],
  })
  const before = lifecycle([b, a])
  const result = previewMaintenanceLifecycle(before)
  expect(result.epistemic.totalConflictLinks).toBe(2)
  expect(result.reflect.blockedConflict).toBe(2)
  expect(result.reflect.promoted).toBe(0)
  expect(result.records.map((e) => e.row.graph.level)).toStrictEqual([2, 2])
  expect(before.records.map((e) => e.conflictMass)).toStrictEqual([0, 0])
})

test("inactive protected history and a previously refuted fact survive both paths", () => {
  const closed = evidence("closed", [], {
    strength: 0.01,
    record: { namespace: "ops", id: "closed", content: "prior", validUntil: 0 },
  })
  const history = evidence("superseded", [], { strength: 0.01 })
  const refuted = evidence("refuted", ["consequence-refute"], { strength: 0.01 })
  const batch = [closed, { ...history, row: { ...history.row, supersededAt: 0 } }, refuted]
  for (const decayEnabled of [true, false]) {
    const result = previewMaintenanceLifecycle(lifecycle(batch, { decayEnabled }))
    expect(result.removedIds).toStrictEqual([])
    expect(result.records.map((e) => e.row.graph.record.id)).toStrictEqual([
      "closed",
      "refuted",
      "superseded",
    ])
    expect(result.records[1]?.row.graph.strength).toBe(Math.fround(0.01))
  }
})

test("a host that cannot copy the declared protection fields rejects the whole snapshot", () => {
  const fresh = evidence("p", ["user-profile"], {
    strength: 0.01,
    record: { namespace: "ops", id: "p", content: "p", validUntil: 0, tags: ["user-profile"] },
  })
  const row = { ...fresh.row, pinned: true, archiveProtected: true }
  const input = lifecycle([{ ...fresh, row }], { nonIdentityTags: ["temp"] })
  for (const field of ["pinned", "validUntil", "archiveProtected", "tags", "nonIdentityTags"]) {
    expect(Object.hasOwn(Object.prototype, field)).toBe(false)
    let writes = 0,
      fullRejected = false,
      decayRejected = false
    try {
      Object.defineProperty(Object.prototype, field, {
        configurable: true,
        set() {
          writes++
        },
      })
      try {
        previewMaintenanceLifecycle(input)
      } catch {
        fullRejected = true
      }
      if (field !== "nonIdentityTags")
        try {
          previewMemoryDecay("ops", [row])
        } catch {
          decayRejected = true
        }
    } finally {
      Reflect.deleteProperty(Object.prototype, field)
    }
    expect(fullRejected).toBe(true)
    expect(decayRejected).toBe(field !== "nonIdentityTags")
    expect(writes).toBe(0)
  }
})
