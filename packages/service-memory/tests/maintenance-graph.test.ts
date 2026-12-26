import { Layer, Deferred, Effect, Exit, Fiber } from "effect"
import { expect, test } from "vite-plus/test"
import {
  createMemory,
  makeMultiSignalAlgorithm,
  InMemoryStorage,
  makeMaintenanceGraph,
  StorageError,
  type GraphFrame,
  type GraphRecord,
  type GraphSnapshot,
} from "../src/index.ts"

const namespace = "lab"
function row(id: string, content = id): GraphRecord {
  return {
    record: { namespace, id, content, tags: [id] },
    level: 1,
    strength: 0.5,
    activationCount: 1,
    sourceType: "recorded",
    connections: [],
    connectionTypes: [],
  }
}
const keep = row("a", "quartz")
const drop = row("b", "pine")
const other = row("c", "gold")
const remove = { kind: "remove", removeId: "b" } as const
const merge = { kind: "merge", keepId: "a", removeId: "b" } as const
const ids = (state: GraphSnapshot) => state.records.map((r) => r.record.id)

test("graph inputs are validated even for unindexed, missing or stale targets", () => {
  const invalid = (record: GraphRecord) =>
    expect(() => makeMaintenanceGraph(namespace, [record], () => Effect.void)).toThrow()
  for (const id of ["", "\u0085", "\ud800"]) {
    invalid({ ...keep, record: { ...keep.record, id } })
    invalid({ ...keep, causedById: id })
    invalid({ ...keep, connections: [{ id, weight: 0.5 }] })
    invalid({ ...keep, connectionTypes: [{ id, kind: "kind" }] })
    expect(() => makeMaintenanceGraph(id, [], () => Effect.void)).toThrow()
  }
  invalid({ ...keep, record: { ...keep.record, namespace: "foreign", content: "?" } })
  invalid({ ...keep, record: { ...keep.record, validFrom: 9, validUntil: 9 } })
  invalid({ ...keep, record: { ...keep.record, tags: ["\ud800"] } })
  invalid({ ...keep, connections: [{ id: "a", weight: -1 }] })
  invalid({
    ...keep,
    connections: [
      { id: "a", weight: 1 },
      { id: "a", weight: 1 },
    ],
  })
  invalid({
    ...keep,
    connectionTypes: [
      { id: "a", kind: "a" },
      { id: "a", kind: "b" },
    ],
  })
  for (const level of [0, 5, 1.5]) invalid({ ...keep, level })
  for (const strength of [NaN, Infinity, -1, 1.1]) invalid({ ...keep, strength })
  for (const activationCount of [1.5, -1, 2 ** 32]) invalid({ ...keep, activationCount })
  expect(() => makeMaintenanceGraph(namespace, [keep, keep], () => Effect.void)).toThrow()
  expect(() =>
    makeMaintenanceGraph(
      namespace,
      [
        { ...keep, auraId: "x" },
        { ...other, auraId: "x" },
      ],
      () => Effect.void,
    ),
  ).toThrow()
})

test("a malformed operation, self merge or counter overflow cannot reach the writer", async () => {
  let calls = 0
  const graph = makeMaintenanceGraph(
    namespace,
    [{ ...keep, activationCount: 0xffff_ffff }, drop],
    () =>
      Effect.sync(() => {
        calls++
      }),
  )
  const reject = async (e: ReturnType<typeof graph.apply>) => {
    expect((await Effect.runPromise(Effect.flip(e)))._tag).toBe("InputError")
  }
  await reject(graph.apply({ ...merge, removeId: "a" }))
  await reject(graph.apply(merge, "compat"))
  await reject(graph.apply({ ...merge, keepId: "" }))
  await reject(graph.apply({ ...remove, removeId: "\ud800" }))
  // @ts-expect-error A merge always has a survivor
  await reject(graph.apply({ kind: "merge", removeId: "b" }))
  // @ts-expect-error Removing an ID cannot specify a survivor
  await reject(graph.apply({ ...remove, keepId: "a" }))
  // @ts-expect-error A command cannot select a namespace
  await reject(graph.apply({ ...remove, namespace: "other" }))
  expect(calls).toBe(0)
  expect(ids(graph.snapshot())).toEqual(["a", "b"])
})

test("a detached graph shares no live rows with inputs, snapshots or the host writer", async () => {
  const record = { ...keep.record, tags: ["a"] }
  const rows = [{ ...keep, record }, drop]
  const frames: GraphFrame[] = []
  const graph = makeMaintenanceGraph(namespace, rows, (frame) =>
    Effect.sync(() => {
      frames.push(frame)
      for (const row of frame.upserts) Reflect.set(row.record, "content", "forged")
    }),
  )
  record.tags.push("extra")
  record.content = "other"
  const initial = graph.snapshot()
  for (const row of initial.records) Reflect.set(row.record, "id", "changed")
  await Effect.runPromise(graph.apply(merge, "compat"))
  expect(frames).toHaveLength(1)
  expect(graph.snapshot().records[0]?.record).toStrictEqual({ ...keep.record, tags: ["a", "b"] })
  expect(graph.snapshot().tags.get("b")).toEqual(new Set())
})

test("failed frames leave all indexes intact and the same command can be retried", async () => {
  let closed = true
  const graph = makeMaintenanceGraph(namespace, [keep, drop], () =>
    closed ? Effect.fail(new StorageError({ reason: "closed" })) : Effect.void,
  )
  const before = graph.snapshot()
  const op = graph.apply(merge, "compat")
  expect((await Effect.runPromise(Effect.flip(op)))._tag).toBe("StorageError")
  expect(graph.snapshot()).toStrictEqual(before)
  closed = false
  await Effect.runPromise(op)
  expect(ids(graph.snapshot())).toEqual(["a"])
  expect(graph.snapshot().records[0]?.activationCount).toBe(2)
})

test("pending writers serialize, readers see the previous graph, interruption cannot tear a frame", () =>
  Effect.runPromise(
    Effect.gen(function* () {
      const started = yield* Deferred.make<void>()
      const resume = yield* Deferred.make<void>()
      const frames: GraphFrame[] = []
      const graph = makeMaintenanceGraph(namespace, [keep, drop, other], (frame) =>
        Effect.gen(function* () {
          frames.push(frame)
          yield* Deferred.succeed(started, undefined)
          yield* Deferred.await(resume)
        }),
      )
      const first = yield* Effect.forkChild(graph.apply(merge, "compat"))
      yield* Deferred.await(started)
      const later = yield* Effect.forkChild(graph.apply({ ...merge, removeId: "c" }, "compat"))
      yield* Effect.yieldNow
      first.interruptUnsafe()
      expect(ids(graph.snapshot())).toEqual(["a", "b", "c"])
      expect(frames).toHaveLength(1)
      yield* Deferred.succeed(resume, undefined)
      expect(Exit.isFailure(yield* Fiber.await(first))).toBe(true)
      yield* Fiber.join(later)
      expect(frames.map((f) => f.deletes)).toStrictEqual([["b"], ["c"]])
      expect(ids(graph.snapshot())).toEqual(["a"])
      expect(graph.snapshot().records[0]?.activationCount).toBe(3)
      expect(graph.snapshot().records[0]?.record.tags).toEqual(["a", "b", "c"])
    }),
  ))

test("a committed snapshot supports graph recall without promoting the removed source label", async () => {
  const linked = {
    ...drop,
    sourceType: "generated",
    connections: [{ id: other.record.id, weight: 0.75 }],
  }
  const graph = makeMaintenanceGraph(namespace, [keep, linked, other], () => Effect.void)
  async function hits(snapshot: GraphSnapshot) {
    const memory = createMemory(
      Layer.merge(
        InMemoryStorage,
        makeMultiSignalAlgorithm({
          nodes: snapshot.nodes,
          expandConnections: true,
        }),
      ),
    )
    try {
      for (const { record } of snapshot.records) await memory.remember(record)
      return (await memory.recall({ namespace, query: "quartz", limit: 3, at: 42 })).map(
        (h) => h.record.id,
      )
    } finally {
      await memory.close()
    }
  }
  expect(await hits(graph.snapshot())).toEqual(["a"])
  await Effect.runPromise(graph.apply(merge, "compat"))
  const after = graph.snapshot()
  expect(after.records[0]?.sourceType).toBe("recorded")
  expect(after.tags.get("b")?.size).toBe(0)
  expect(await hits(after)).toEqual(["a", "c"])
  await Effect.runPromise(graph.apply({ kind: "remove", removeId: "c" }))
  expect(await hits(graph.snapshot())).toEqual(["a"])
})

test("a tombstone cannot free a slot early and a type-only key is retained on transfer", async () => {
  const initial = [
    { id: "b", weight: 1 },
    ...Array.from({ length: 49 }, (_, i) => ({ id: String(i), weight: 1 })),
  ]
  const incoming = {
    ...drop,
    connections: [{ id: "c", weight: 0.6 }],
    connectionTypes: [{ id: "c", kind: "tag" }],
  }
  for (const full of [false, true]) {
    const row = {
      ...keep,
      connections: full ? initial : initial.slice(1),
      connectionTypes: [{ id: "c", kind: "host" }],
    }
    const graph = makeMaintenanceGraph(namespace, [row, incoming], () => Effect.void)
    await Effect.runPromise(graph.apply(merge, "compat"))
    const result = graph.snapshot().records[0]
    expect(result?.connections.length).toBe(full ? 49 : 50)
    expect(result?.connections.some((edge) => edge.id === "c")).toBe(!full)
    expect(result?.connectionTypes).toEqual([{ id: "c", kind: "host" }])
  }
})

test("caller mutation after creating the operation cannot redirect a deletion", async () => {
  const graph = makeMaintenanceGraph(namespace, [keep, drop, other], () => Effect.void)
  const command = { kind: "remove" as const, removeId: "b" }
  const op = graph.apply(command)
  command.removeId = "c"
  await Effect.runPromise(op)
  expect(ids(graph.snapshot())).toEqual(["a", "c"])
})
