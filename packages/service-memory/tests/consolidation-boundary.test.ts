import { Cause, Deferred, Effect, Exit, Fiber } from "effect"
import { expect, test } from "vite-plus/test"
import {
  findSimilarMemoryPairs,
  makeMaintenanceGraph,
  previewMemoryDecay,
  StorageError,
  type GraphRecord,
} from "../src/index.ts"

const ns = "lab"
function row(id: string, strength = 0.5, content = "quartz"): GraphRecord {
  return {
    record: { namespace: ns, id, content, tags: [id] },
    strength,
    level: 1,
    activationCount: 0,
    sourceType: "recorded",
    connections: [],
    connectionTypes: [],
  }
}

const z = row("z")
const a = row("a")
const c = row("c", 0.6)
const closed = () => Effect.fail(new StorageError({ reason: "closed" }))

test("pair display order does not decide ties or freeze importance for a batch", async () => {
  const input = [z, a, c]
  const display = findSimilarMemoryPairs(
    ns,
    input.map((r) => r.record),
    0.85,
  )
  expect(display.map(({ left, right }) => left + right)).toStrictEqual(["ac", "az", "cz"])
  const graph = makeMaintenanceGraph(ns, input, () => Effect.void)
  const run = graph.consolidate("compat")
  const result = await Effect.runPromise(run)
  expect(result).toStrictEqual({ checked: 3, merged: 2, mergedIds: ["a", "c"], failures: [] })
  expect(graph.snapshot().records.map((r) => r.record.id)).toStrictEqual(["z"])
  expect(graph.snapshot().records[0]).not.toHaveProperty("salience")
  expect(await Effect.runPromise(run)).toStrictEqual({
    checked: 0,
    merged: 0,
    mergedIds: [],
    failures: [],
  })
})

test("a transferred conflict blocks the very next pair", async () => {
  const source = {
    ...a,
    connections: [{ id: "c", weight: 0.75 }],
    connectionTypes: [{ id: "c", kind: "REFuTes" }],
  }
  const graph = makeMaintenanceGraph(ns, [{ ...z, strength: 0.9 }, source, c], () => Effect.void)
  const result = await Effect.runPromise(graph.consolidate("compat"))
  expect(result.mergedIds).toStrictEqual(["a"])
  expect(graph.snapshot().records[0]?.connectionTypes).toStrictEqual(source.connectionTypes)
})

test("a rejected frame cannot count or mark either endpoint removed", async () => {
  const attempts: string[] = []
  const graph = makeMaintenanceGraph(ns, [z, a, c], (frame) => {
    attempts.push(...frame.deletes)
    return attempts.length === 1 ? closed() : Effect.void
  })
  const result = await Effect.runPromise(graph.consolidate("compat"))
  expect(attempts).toStrictEqual(["a", "z", "a"])
  expect(result).toStrictEqual({
    checked: 3,
    merged: 2,
    mergedIds: ["z", "a"],
    failures: [{ keepId: "z", removeId: "a", reason: "closed" }],
  })
  expect(graph.snapshot().records[0]?.record.tags).toStrictEqual(["c", "z", "a"])
})

test("storage failures keep earlier durable frames and permit a later retry", async () => {
  let calls = 0
  const graph = makeMaintenanceGraph(ns, [z, a, c], () => (++calls === 2 ? closed() : Effect.void))
  const run = graph.consolidate("compat")
  const result = await Effect.runPromise(run)
  expect(result.mergedIds).toStrictEqual(["a"])
  expect(result.failures).toStrictEqual([{ keepId: "z", removeId: "c", reason: "closed" }])
  expect(graph.snapshot().ngram).toStrictEqual(new Set(["z", "c"]))
  expect((await Effect.runPromise(run)).mergedIds).toStrictEqual(["c"])
})

test("invalid counts, defects and interrupts are not recoverable append failures", async () => {
  const overflow = makeMaintenanceGraph(
    ns,
    [
      { ...z, activationCount: 0xffff_ffff },
      { ...a, activationCount: 1 },
    ],
    () => Effect.die("invalid batch reached writer"),
  )
  expect((await Effect.runPromise(Effect.flip(overflow.consolidate("compat"))))._tag).toBe(
    "InputError",
  )
  for (const failure of [Effect.die("defect"), Effect.interrupt]) {
    const graph = makeMaintenanceGraph(ns, [z, a, c], () => failure)
    const before = graph.snapshot()
    expect(Exit.isFailure(await Effect.runPromiseExit(graph.consolidate("compat")))).toBe(true)
    expect(graph.snapshot()).toStrictEqual(before)
  }
})

test("salience is rounded as f32 on entry and clamped only for comparison", async () => {
  for (const value of [NaN, Infinity, Number.MAX_VALUE]) {
    const bad = { ...a, salience: value }
    expect(() => makeMaintenanceGraph(ns, [bad], () => Effect.void)).toThrow()
    expect(() =>
      previewMemoryDecay(ns, [
        { graph: bad, pinned: false, supersededAt: null, archiveProtected: false },
      ]),
    ).toThrow()
  }
  const graph = makeMaintenanceGraph(
    ns,
    [
      { ...z, salience: 1.7 },
      { ...a, salience: 1.8 },
    ],
    () => Effect.void,
  )
  expect((await Effect.runPromise(graph.consolidate("compat"))).mergedIds).toStrictEqual(["a"])
  expect(graph.snapshot().records[0]?.salience).toBe(Math.fround(1.7))
})

test("one permit covers the entire pass, including planning after a queued writer", () =>
  Effect.runPromise(
    Effect.gen(function* () {
      const started = yield* Deferred.make<void>()
      const resume = yield* Deferred.make<void>()
      const ids: string[] = []
      const graph = makeMaintenanceGraph(ns, [z, a, c], (frame) =>
        Effect.gen(function* () {
          ids.push(...frame.deletes)
          if (ids.length === 1) {
            yield* Deferred.succeed(started, undefined)
            yield* Deferred.await(resume)
          }
        }),
      )
      const run = graph.consolidate("compat")
      const batch = yield* Effect.forkChild(run)
      yield* Deferred.await(started)
      const manual = yield* Effect.forkChild(graph.apply({ kind: "remove", removeId: "z" }))
      const later = yield* Effect.forkChild(run)
      yield* Effect.yieldNow
      expect(graph.snapshot().records).toHaveLength(3)
      yield* Deferred.succeed(resume, undefined)
      expect((yield* Fiber.join(batch)).mergedIds).toStrictEqual(["a", "c"])
      yield* Fiber.join(manual)
      expect((yield* Fiber.join(later)).checked).toBe(0)
      expect(ids).toStrictEqual(["a", "c", "z"])
      expect(graph.snapshot().records).toStrictEqual([])
    }),
  ))

test("interruption after starting a frame preserves that frame and stops before the next", () =>
  Effect.runPromise(
    Effect.gen(function* () {
      const started = yield* Deferred.make<void>()
      const finish = yield* Deferred.make<void>()
      const committed: string[] = []
      const graph = makeMaintenanceGraph(ns, [z, a, c], ({ deletes }) =>
        Effect.gen(function* () {
          yield* Deferred.succeed(started, undefined)
          yield* Deferred.await(finish)
          committed.push(...deletes)
        }),
      )
      const operation = graph.consolidate("compat")
      const batch = yield* Effect.forkChild(operation)
      yield* Deferred.await(started)
      batch.interruptUnsafe()
      yield* Deferred.succeed(finish, undefined)
      expect(Exit.isFailure(yield* Fiber.await(batch))).toBe(true)
      expect(committed).toStrictEqual(["a"])
      expect(graph.snapshot().ngram).toStrictEqual(new Set(["z", "c"]))
      expect((yield* operation).mergedIds).toStrictEqual(["c"])
    }),
  ))

test("an interrupt or defect during failure cleanup must stop the pass with its entire cause", async () => {
  const error = new StorageError({ reason: "closed" })
  const problems = [
    Effect.ensuring(Effect.fail(error), Effect.interrupt),
    Effect.ensuring(Effect.fail(error), Effect.die("cleanup failed")),
    Effect.failCause(Cause.combine(Cause.fail(error), Cause.die("cleanup failed"))),
  ]
  // Effect 4 promotes a typed failure to Die when a finalizer dies. Compare
  // to the writer itself, including both payloads and their original order.
  const reasons = (cause: Cause.Cause<unknown>) =>
    cause.reasons.map((r) => {
      if (Cause.isFailReason(r)) return [r._tag, r.error]
      if (Cause.isDieReason(r)) return [r._tag, r.defect]
      return [r._tag]
    })
  for (const problem of problems) {
    const original = await Effect.runPromiseExit(problem)
    if (!Exit.isFailure(original)) throw new Error("writer did not fail")
    expect(original.cause.reasons).toHaveLength(2)
    const attempts: string[] = []
    const graph = makeMaintenanceGraph(ns, [z, a, c], ({ deletes }) => {
      attempts.push(...deletes)
      return attempts.length === 1 ? problem : Effect.void
    })
    const before = graph.snapshot()
    const exit = await Effect.runPromiseExit(graph.consolidate("compat"))
    expect(attempts).toStrictEqual(["a"])
    expect(graph.snapshot()).toStrictEqual(before)
    if (!Exit.isFailure(exit)) throw new Error("cleanup failure was lost")
    expect(reasons(exit.cause)).toStrictEqual(reasons(original.cause))
    expect(Cause.hasInterrupts(exit.cause)).toBe(Cause.hasInterrupts(original.cause))
    expect(Cause.hasDies(exit.cause)).toBe(Cause.hasDies(original.cause))
  }
})

test("multiple typed storage failures still describe one rejected frame", async () => {
  const graph = makeMaintenanceGraph(ns, [z, a], () =>
    Effect.failCause(
      Cause.combine(
        Cause.fail(new StorageError({ reason: "primary" })),
        Cause.fail(new StorageError({ reason: "secondary" })),
      ),
    ),
  )
  const report = await Effect.runPromise(graph.consolidate("compat"))
  expect(report.failures).toStrictEqual([
    { keepId: "z", removeId: "a", reason: "primary\nsecondary" },
  ])
  expect(report.mergedIds).toStrictEqual([])
  expect(graph.snapshot().records).toHaveLength(2)
})
