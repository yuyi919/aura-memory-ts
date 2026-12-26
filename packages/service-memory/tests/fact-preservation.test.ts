import { Effect } from "effect"
import { expect, test } from "vite-plus/test"
import {
  makeMaintenanceGraph,
  StorageError,
  type GraphFrame,
  type GraphRecord,
  type MemoryRecord,
} from "../src/index.ts"

const namespace = "lab"
const content = "The orchard has a green gate"
const merge = { kind: "merge", keepId: "a", removeId: "b" } as const

function row(
  id: string,
  record: Partial<MemoryRecord> = {},
  metadata: Partial<GraphRecord> = {},
): GraphRecord {
  return {
    record: { id, namespace, content, pinned: false, ...record },
    strength: 0.5,
    activationCount: 2,
    level: 1,
    sourceType: "recorded",
    connections: [],
    connectionTypes: [],
    ...metadata,
  }
}
const a = row("a")
const b = row("b")
const legacy = { ...b, record: { id: "b", namespace, content } }
const outsider = (metadata: Partial<GraphRecord>) =>
  row("c", { content: "separate witness" }, metadata)

function batch(input: readonly GraphRecord[]) {
  const journal: GraphFrame[] = []
  const graph = makeMaintenanceGraph(namespace, input, (frame) =>
    Effect.sync(() => {
      journal.push(frame)
    }),
  )
  return { graph, journal }
}

const cases: [string, ...GraphRecord[]][] = [
  [
    "opposite signs",
    row("a", { content: "The balance is +10 USD" }),
    row("b", { content: "The balance is -10 USD" }),
  ],
  [
    "swapped amounts",
    row("a", { content: "Ada spent 10 and Bob spent 20" }),
    row("b", { content: "Ada spent 20 and Bob spent 10" }),
  ],
  [
    "roles",
    row("a", { content: "The owner is Alice and the reviewer is Bob and both agreed." }),
    row("b", { content: "The owner is Bob and the reviewer is Alice and both agreed." }),
  ],
  ["punctuation", row("a", { content: "Account 123.45" }), row("b", { content: "Account 123,45" })],
  ["case", row("a", { content: "The key is abcd" }), row("b", { content: "The key is ABCD" })],
  ["negation", a, row("b", { content: "The orchard has no green gate" })],
  [
    "disjoint dates",
    row("a", { validFrom: 10, validUntil: 20 }),
    row("b", { validFrom: 30, validUntil: 40 }),
  ],
  [
    "adjacent dates",
    row("a", { validFrom: 10, validUntil: 20 }),
    row("b", { validFrom: 20, validUntil: 40 }),
  ],
  [
    "overlap",
    row("a", { validFrom: 10, validUntil: 20 }),
    row("b", { validFrom: 10, validUntil: 21 }),
  ],
  ["open end", a, row("b", { validUntil: 20 })],
  ["one ulp", row("a", { validFrom: 1.1179999999999999 }), row("b", { validFrom: 1.118 })],
  ["unknown pin", a, legacy],
  ["both pins unknown", { ...a, record: { id: "a", namespace, content } }, legacy],
  ["pinned", a, row("b", { pinned: true })],
  ["both pinned", row("a", { pinned: true }), row("b", { pinned: true })],
  ["different provenance", a, row("b", {}, { sourceType: "inferred" })],
  [
    "unknown provenance",
    row("a", {}, { sourceType: "custom" }),
    row("b", {}, { sourceType: "custom" }),
  ],
  ["different levels", a, row("b", {}, { level: 4 })],
  ["salience", a, row("b", {}, { salience: 1 })],
  ["tag order", row("a", { tags: ["1", "2"] }), row("b", { tags: ["2", "1"] })],
  ["alias", a, row("b", {}, { auraId: "external" })],
  ["outbound", a, row("b", {}, { connections: [{ id: "c", weight: 0.5 }] })],
  ["outbound type", a, row("b", {}, { connectionTypes: [{ id: "c", kind: "refutes" }] })],
  ["outbound cause", a, row("b", {}, { causedById: "c" })],
  ["inbound", a, b, outsider({ connections: [{ id: "b", weight: 0.5 }] })],
  ["inbound type", a, b, outsider({ connectionTypes: [{ id: "b", kind: "supports" }] })],
  ["inbound cause", a, b, outsider({ causedById: "b" })],
]
for (const tag of [
  "consequence-unit",
  "consequence-refute",
  "consequence-support",
  "consequence-inconclusive",
])
  cases.push([tag, row("a", { tags: [tag] }), row("b", { tags: [tag] })])

for (const [name, ...input] of cases) {
  test("preserve facts in both orders and entry points — " + name, async () => {
    for (const policy of [undefined, "safe"] as const) {
      for (const rows of [input, input.toReversed()]) {
        const { graph, journal } = batch(rows)
        const before = graph.snapshot()
        const report = await Effect.runPromise(graph.consolidate(policy))
        if (name !== "negation") expect(report.checked).toBeGreaterThan(0)
        expect(report.merged).toBe(0)
        for (const change of [merge, { ...merge, keepId: "b", removeId: "a" }])
          expect((await Effect.runPromise(Effect.flip(graph.apply(change, policy))))._tag).toBe(
            "InputError",
          )
        expect(journal).toStrictEqual([])
        expect(graph.snapshot()).toStrictEqual(before)
      }
    }
  })
}

test("explicit unpinned duplicates can coalesce and their activity survives", async () => {
  for (const operation of ["apply", "consolidate"]) {
    const facts = { tags: ["gate"], validFrom: 10, validUntil: 20 }
    const { graph, journal } = batch([row("a", facts), row("b", facts)])
    if (operation === "apply") await Effect.runPromise(graph.apply(merge))
    else expect((await Effect.runPromise(graph.consolidate())).mergedIds).toStrictEqual(["b"])
    const records = graph.snapshot().records
    expect(records).toHaveLength(1)
    expect(records[0]?.record).toStrictEqual(row("a", facts).record)
    expect(records[0]?.activationCount).toBe(4)
    expect(journal).toStrictEqual([{ namespace, deletes: ["b"], upserts: records }])
    await Effect.runPromise(graph.apply(merge))
    expect(journal).toHaveLength(1)
  }
})

test("an unknown policy is never an opt-in to unsafe merging", async () => {
  const { graph, journal } = batch([a, b])
  for (const invalid of ["", "Compat", "compat ", {}, null, 1]) {
    // @ts-expect-error exercise JS calls outside the policy union
    const pass = graph.consolidate(invalid)
    // @ts-expect-error exercise JS calls outside the policy union
    const manual = graph.apply(merge, invalid)
    expect((await Effect.runPromise(Effect.flip(pass)))._tag).toBe("InputError")
    expect((await Effect.runPromise(Effect.flip(manual)))._tag).toBe("InputError")
  }
  expect(journal).toHaveLength(0)
})

test("manual and batch safety checks use the latest rows after another frame commits", async () => {
  for (const manual of [true, false]) {
    const { graph, journal } = batch([a, b, row("c", { tags: ["extra"] })])
    const pending = graph.apply(merge)
    const pass = graph.consolidate()
    await Effect.runPromise(graph.apply({ ...merge, removeId: "c" }, "compat"))
    if (manual) expect((await Effect.runPromise(Effect.flip(pending)))._tag).toBe("InputError")
    else expect((await Effect.runPromise(pass)).merged).toBe(0)
    expect(journal).toHaveLength(1)
    expect(graph.snapshot().records).toHaveLength(2)
  }
})

test("a failed safe write preserves both facts for a later retry", async () => {
  let open = false
  const graph = makeMaintenanceGraph(namespace, [a, b], () =>
    open ? Effect.void : Effect.fail(new StorageError({ reason: "closed" })),
  )
  const pass = graph.consolidate()
  expect((await Effect.runPromise(pass)).failures).toStrictEqual([
    { keepId: "a", removeId: "b", reason: "closed" },
  ])
  expect(graph.snapshot().records).toStrictEqual([a, b])
  open = true
  expect((await Effect.runPromise(pass)).mergedIds).toStrictEqual(["b"])
})

test("inherited merge fields never authorize either a manual or batch write", () => {
  for (const key of ["validFrom", "tags"]) {
    const right =
      key === "validFrom" ? row("b", { validFrom: 9 }) : row("b", { tags: ["separate"] })
    const { graph, journal } = batch([a, right])
    let manual, pass
    expect(Object.hasOwn(Object.prototype, key)).toBe(false)
    try {
      Object.defineProperty(Object.prototype, key, {
        value: key === "validFrom" ? 9 : ["separate"],
        writable: true,
        configurable: true,
      })
      manual = Effect.runSyncExit(graph.apply(merge))
      pass = Effect.runSync(graph.consolidate())
    } finally {
      Reflect.deleteProperty(Object.prototype, key)
    }
    expect(manual._tag).toBe("Failure")
    expect(pass.merged).toBe(0)
    expect(journal).toHaveLength(0)
    expect(graph.snapshot().records).toStrictEqual([a, right])
  }
})

test("a missing explicit survivor cannot be supplied by a prototype", () => {
  const { graph, journal } = batch([a, b])
  expect(Object.hasOwn(Object.prototype, "keepId")).toBe(false)
  let outcome
  try {
    Object.defineProperty(Object.prototype, "keepId", {
      value: "a",
      writable: true,
      configurable: true,
    })
    // @ts-expect-error runtime boundary for an untyped caller
    outcome = Effect.runSyncExit(graph.apply({ kind: "merge", removeId: "b" }))
  } finally {
    Reflect.deleteProperty(Object.prototype, "keepId")
  }
  expect(outcome._tag).toBe("Failure")
  expect(journal).toHaveLength(0)
  expect(graph.snapshot().records).toHaveLength(2)
})

test("a host setter installed after graph creation cannot strip frame and snapshot fields", () => {
  for (const key of ["validFrom", "content", "tags"]) {
    const props = { tags: ["gate"], validFrom: 9 }
    const { graph, journal } = batch([row("a", props), row("b", props)])
    let result,
      snapshot,
      calls = 0
    expect(Object.hasOwn(Object.prototype, key)).toBe(false)
    try {
      Object.defineProperty(Object.prototype, key, {
        set() {
          calls++
        },
        configurable: true,
      })
      result = Effect.runSync(graph.consolidate())
      snapshot = graph.snapshot()
    } finally {
      Reflect.deleteProperty(Object.prototype, key)
    }
    expect(result.merged).toBe(1)
    expect(calls).toBe(0)
    expect(snapshot.records).toStrictEqual(graph.snapshot().records)
    expect(journal).toStrictEqual([
      { namespace, deletes: ["b"], upserts: graph.snapshot().records },
    ])
    const record = journal[0]?.upserts[0]?.record
    if (!record?.tags) throw new Error("Lost graph frame")
    Reflect.set(record.tags, 0, "edited")
    expect(graph.snapshot().records[0]?.record.tags).toStrictEqual(["gate"])
    expect(snapshot.records[0]?.record.tags).toStrictEqual(["gate"])
  }
})
