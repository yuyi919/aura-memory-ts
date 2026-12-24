import { Cause, Clock, Effect, Exit, Fiber, Layer, ManagedRuntime, Option, Scheduler } from "effect"
import { clockAt } from "./clock.ts"
import {
  contextCapsule,
  DefaultNoopLlmLayer,
  makeTemporalMemory,
  memoryActivity,
  recall,
  recallAsOf,
  recallAt,
  remember,
  LLM,
  Storage,
  type MemoryRecord,
  type Hit,
} from "../src/index.ts"
import { expect, test } from "vite-plus/test"
import golden from "../../../fixtures/golden/phase-2/temporal.json" with { type: "json" }
import { prepareRecall } from "../src/expansion.ts"
import { createMultiSignalSearch } from "../src/multisignal.ts"

const namespace = "lab"
test("temporal ranking uses full namespace statistics and scores only visible rows", () => {
  const sample = golden.cases.find(
    (row) => row.name === "invisible documents change namespace statistics",
  )
  if (!sample) throw new Error("missing temporal fixture")
  const records = sample.input.documents.map((row) => ({ ...row, namespace }))
  const query = { namespace, at: 100, query: "quartz cedar", limit: 2 }
  const plan = prepareRecall({ trust: { recencyBoostMax: 0 } })
  const rank = createMultiSignalSearch(plan, true)
  const result = rank(records, query, "family", undefined, 1_700_000_000)
  expect(result.ranked.map((h) => [h.record.id, h.score])).toStrictEqual(
    sample.expected.steps[0]?.hits?.map((h) => [h.id, h.score]),
  )
})

const atTime = (seconds: number) => Effect.provideService(Clock.Clock, clockAt(seconds * 1000))
const provideMemory = (layer = makeTemporalMemory()) =>
  Effect.provide(layer.pipe(Layer.provide(DefaultNoopLlmLayer)))
const activity = (id: string, scope = namespace) =>
  Effect.map(memoryActivity(scope, id), Option.getOrThrow)
const ids = (hits: readonly Hit[]) => hits.map((hit) => hit.record.id)

test("the Rust corpus covers both kinds of read, errors, activation counts and top-ten cutoff", () => {
  const steps = golden.cases.map(({ expected }) => expected.steps).flat()
  expect(golden.cases).toHaveLength(7)
  expect(steps).toHaveLength(32)
  expect(steps.flatMap((step) => step.hits ?? [])).toHaveLength(53)
  expect(steps.filter((step) => "error" in step)).toHaveLength(6)
})

test.each(golden.cases)("matches every Rust transition for $name", ({ input, expected }) => {
  const layer = makeTemporalMemory({ expandConnections: false, trust: { recencyBoostMax: 0 } })
  return Effect.runPromise(
    Effect.gen(function* () {
      const times = new Map<string, number>()
      for (const [i, doc] of input.documents.entries()) {
        const createdAt = 1_700_000_000 + i
        yield* remember({ ...doc, namespace: input.namespace }).pipe(atTime(createdAt))
        times.set(doc.id, createdAt)
      }
      const counts = Effect.gen(function* () {
        const entries: Record<string, number> = {}
        for (const { id } of input.documents) {
          const row = yield* activity(id, input.namespace)
          expect(row.createdAt).toBe(times.get(id))
          entries[id] = row.activationCount
        }
        return entries
      })
      expect(yield* counts).toStrictEqual(expected.initial)
      expect(input.steps).toHaveLength(expected.steps.length)
      for (const [i, step] of input.steps.entries()) {
        const result = expected.steps[i]
        if (!result) throw new Error("missing Rust step")
        expect(step.expandConnections).toBe(false)
        const { kind, query, limit } = step
        const at = typeof step.at === "number" ? step.at : (times.get(step.at) ?? Number(step.at))
        const run = kind === "asOf" ? recallAsOf : recallAt
        const op = run({ namespace: input.namespace, query, limit, at })
        const before = yield* counts
        if ("error" in result) {
          const error = yield* Effect.flip(op)
          expect([error._tag, error.reason]).toEqual(["InputError", result.error])
        } else {
          const hits = yield* op
          expect(
            hits.map(({ record, score }) => ({
              id: record.id,
              score,
              activationCount: before[record.id],
            })),
          ).toStrictEqual(result.hits)
        }
        expect(yield* counts).toStrictEqual(result.activationCounts)
      }
    }).pipe(atTime(1_700_001_000), provideMemory(layer)),
  )
})

const row = { namespace, id: "entry", content: "quartz" }
const q = { namespace, query: "quartz", limit: 5, at: 101.125 }
test("system time drives activation, business reads and capsules never mutate the state", () =>
  Effect.runPromise(
    Effect.gen(function* () {
      expect(Option.isNone(yield* memoryActivity(namespace, row.id))).toBe(true)
      yield* remember(row).pipe(atTime(q.at))
      const before = yield* activity(row.id)
      expect(before).toStrictEqual({
        createdAt: q.at,
        lastActivated: q.at,
        activationCount: 0,
        activationVelocity: 0,
        strength: Math.fround(0.4),
      })
      const beforeWrite = { ...q, at: q.at - 0.001 }
      expect(yield* recallAt(beforeWrite)).toStrictEqual([])
      const business = yield* recallAsOf(beforeWrite)
      expect(ids(business)).toStrictEqual([row.id])
      expect(yield* recall(q)).toStrictEqual(business)
      expect((yield* contextCapsule(beforeWrite, 128)).entries.map((e) => e.id)).toEqual([row.id])
      expect(yield* activity(row.id)).toStrictEqual(before)
      const hits = yield* recallAt(q)
      expect(hits).toStrictEqual(business)
      const activated = yield* activity(row.id)
      expect(activated).toStrictEqual({
        ...before,
        lastActivated: 102.75,
        activationCount: 1,
        activationVelocity: Math.fround(Math.fround(0.3) * 100),
        strength: Math.fround(0.6),
      })
      expect((yield* recallAsOf(q))[0]?.score).toBeGreaterThan(hits[0]?.score ?? 1)
      expect((yield* Effect.flip(remember({ ...row, content: "stale" })))._tag).toBe("StorageError")
      expect((yield* Effect.flip(recallAt({ ...q, limit: 0 })))._tag).toBe("InputError")
      expect((yield* Effect.flip(memoryActivity("", row.id)))._tag).toBe("InputError")
      expect((yield* Effect.flip(memoryActivity(namespace, "\ud800")))._tag).toBe("InputError")
      expect(yield* activity(row.id)).toStrictEqual(activated)
    }).pipe(
      atTime(102.75),
      provideMemory(makeTemporalMemory({ nodes: [{ namespace, id: row.id, strength: 0.4 }] })),
    ),
  ))

test("co-recalled links expand the next visible read only after crossing the f32 threshold", () =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* remember({ ...row, content: "x", tags: ["🪐", "🛰"] })
      yield* remember({ namespace, id: "peer", content: "y", tags: ["🪐"], validFrom: 100 })
      const pair = { ...q, query: "🪐" }
      const single = { ...q, query: "🛰" }
      expect(ids(yield* recallAt(pair)).sort()).toEqual(["entry", "peer"])
      expect(ids(yield* recallAsOf(single))).toEqual(["entry"])
      yield* recallAt(pair)
      expect(ids(yield* recallAsOf(single))).toEqual(["entry", "peer"])
      expect(ids(yield* recallAsOf({ ...single, at: 99 }))).toEqual(["entry"])
      expect((yield* activity("peer")).activationCount).toBe(2)
    }).pipe(atTime(100), provideMemory()),
  ))

test("an invalid system clock cannot insert a row or commit an activation", () =>
  Effect.runPromise(
    Effect.gen(function* () {
      expect((yield* Effect.flip(remember(row).pipe(atTime(Infinity))))._tag).toBe("StorageError")
      const store = yield* Storage
      if (!store.read) throw new Error("missing memory read")
      expect(yield* store.read(namespace)).toEqual([])
      yield* remember(row)
      const before = yield* activity(row.id)
      expect((yield* Effect.flip(recallAt(q).pipe(atTime(1e15))))._tag).toBe("StorageError")
      expect(yield* activity(row.id)).toStrictEqual(before)
    }).pipe(atTime(100), provideMemory()),
  ))

test("widen the SDR and n-gram pool when the best documents lie outside the window", () => {
  const docs: MemoryRecord[] = Array.from({ length: 30 }, (_, i) => ({
    namespace,
    id: String(i),
    content: "quartz",
    validFrom: 300,
  }))
  const visible = { ...row, content: "quartz cargo" }
  const search = createMultiSignalSearch(undefined, true)
  const result = search([...docs, visible], { ...q, limit: 1 })
  for (const hits of [result.sdr, result.ngram, result.bm25]) expect(ids(hits)).toEqual([row.id])
})

test("activity and namespace statistics are local to one acquisition and scope even for identical IDs", async () => {
  const layer = makeTemporalMemory()
  const run = Effect.gen(function* () {
    expect(Option.isNone(yield* memoryActivity(namespace, row.id))).toBe(true)
    yield* remember(row)
    yield* remember({ ...row, namespace: "other" }).pipe(atTime(101))
    const left = yield* recallAt(q)
    const right = yield* recallAsOf({ ...q, namespace: "other" })
    expect(right[0]?.record.namespace).toBe("other")
    expect(right[0]?.score).toBe(left[0]?.score)
    expect((yield* activity(row.id)).activationCount).toBe(1)
    expect((yield* activity(row.id, "other")).activationCount).toBe(0)
    expect((yield* activity(row.id, "other")).createdAt).toBe(101)
  }).pipe(atTime(101), provideMemory(layer))
  await Effect.runPromise(run)
  await Effect.runPromise(run)
})

test("a not-yet-known vector cannot trigger a query or bring a future document into the page", () => {
  const requests: string[] = []
  const model = Layer.succeed(LLM, {
    embed: (text, kind) =>
      Effect.sync(() => {
        requests.push(kind)
        return text === "invisible" || kind === "query" ? Option.some([1]) : Option.none()
      }),
  })
  const layer = makeTemporalMemory({}, "embedding_only").pipe(Layer.provide(model))
  return Effect.runPromise(
    Effect.gen(function* () {
      yield* remember(row)
      yield* remember({ ...row, id: "late", content: "invisible" }).pipe(atTime(110))
      expect(ids(yield* recallAt(q))).toEqual([row.id])
      expect(requests).toEqual(["document", "document"])
      expect(ids(yield* recallAsOf(q))).toEqual(["late"])
      expect(requests).toEqual(["document", "document", "query"])
      expect((yield* activity("late")).activationCount).toBe(0)
    }).pipe(atTime(100), Effect.provide(layer)),
  )
})

test("an interrupted query leaves no activation, concurrent successful reads each commit once", async () => {
  let interrupted = true
  const model = Layer.succeed(LLM, {
    embed: (_text, kind) =>
      kind === "query" && interrupted
        ? Effect.interrupt
        : Effect.yieldNow.pipe(Effect.as(Option.some([1]))),
  })
  const runtime = ManagedRuntime.make(makeTemporalMemory().pipe(Layer.provide(model)))
  try {
    await runtime.runPromise(remember(row).pipe(atTime(100)))
    const op = recallAt(q).pipe(atTime(150))
    const failure = await runtime.runPromiseExit(op)
    expect(Exit.isFailure(failure) && Cause.hasInterrupts(failure.cause)).toBe(true)
    expect((await runtime.runPromise(activity(row.id))).activationCount).toBe(0)
    interrupted = false
    const pages = await Promise.all(Array.from({ length: 6 }, () => runtime.runPromise(op)))
    for (const page of pages) expect(ids(page)).toStrictEqual([row.id])
    expect((await runtime.runPromise(activity(row.id))).activationCount).toBe(6)
  } finally {
    await runtime.dispose()
  }
})

test("a direct non-finite candidate limit cannot start an unbounded widening loop", () => {
  const search = createMultiSignalSearch(undefined, true)
  expect(search([row], { ...q, limit: Number.NaN }).ranked).toStrictEqual([])
})

test("a scheduler yield cannot expose a saved row before its creation time and trust metadata", async () => {
  const runtime = ManagedRuntime.make(makeTemporalMemory().pipe(Layer.provide(DefaultNoopLlmLayer)))
  try {
    await runtime.runPromise(Effect.void)
    // Vary the automatic yield point, including the transition between storage and history.
    for (let budget = 3; budget <= 60; budget++) {
      const scope = "yield-" + budget
      const write = runtime.runPromise(
        remember({ ...row, namespace: scope }).pipe(
          atTime(100),
          Effect.provideService(Scheduler.MaxOpsBeforeYield, budget),
        ),
      )
      const page = runtime.runSync(recallAsOf({ ...q, namespace: scope }).pipe(atTime(100)))
      const state = runtime.runSync(memoryActivity(scope, row.id))
      const system = runtime.runSync(recallAt({ ...q, namespace: scope }).pipe(atTime(100)))
      await write
      expect(system, scope).toStrictEqual(page)
      expect(page.length, scope).toBe(Number(Option.isSome(state)))
      if (page.length) {
        // Rust rrf_fuse adds three rounded 1/61 votes before dividing by rounded 3/61.
        // See multisignal.json, q01. A perfect three-way match is one f32 step below 1.
        const threeFirstPlaces = 0.9999999403953552
        const freshTrust = Math.fround(Math.fround(0.7) * Math.fround(0.85))
        expect(page[0]?.score).toBe(Math.fround(threeFirstPlaces * freshTrust))
      }
      expect((await runtime.runPromise(activity(row.id, scope))).createdAt).toBe(100)
    }
  } finally {
    await runtime.dispose()
  }
})

test("cancelling during a scheduler yield cannot commit an interrupted activation", async () => {
  const runtime = ManagedRuntime.make(makeTemporalMemory().pipe(Layer.provide(DefaultNoopLlmLayer)))
  try {
    await runtime.runPromise(remember(row).pipe(atTime(100)))
    let successful = 0
    let cancelled = 0
    for (let budget = 8; budget <= 64; budget++) {
      const op = recallAt(q).pipe(
        atTime(100),
        Effect.provideService(Scheduler.MaxOpsBeforeYield, budget),
      )
      const fiber = runtime.runFork(op)
      fiber.interruptUnsafe()
      const exit = await Effect.runPromise(Fiber.await(fiber))
      if (Exit.isSuccess(exit)) successful++
      else {
        expect(Cause.hasInterrupts(exit.cause)).toBe(true)
        cancelled++
      }
      expect((await runtime.runPromise(activity(row.id))).activationCount, "yield-" + budget).toBe(
        successful,
      )

      // A completed call at the same budget is the positive control. The explicit
      // handoff now makes *all* immediate cancellations reach the read phase.
      const completed = runtime.runFork(op)
      const result = await Effect.runPromise(Fiber.await(completed))
      completed.interruptUnsafe()
      expect(Exit.isSuccess(result)).toBe(true)
      successful++
      expect((await runtime.runPromise(activity(row.id))).activationCount).toBe(successful)
    }
    expect(cancelled).toBe(57)
    expect(successful).toBe(57)
  } finally {
    await runtime.dispose()
  }
})

test("the storage and activity maps use one snapshot of caller-controlled identifiers", () =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* remember(row)
      yield* recallAt(q)
      const store = yield* Storage
      let reads = 0
      const saved = yield* store
        .save({
          namespace,
          get id() {
            return ++reads === 1 ? "new" : row.id
          },
          content: "forged",
        })
        .pipe(atTime(115))
      expect(saved.id).toBe("new")
      expect(reads).toBe(1)
      expect((yield* activity(row.id)).activationCount).toBe(1)
      expect((yield* activity(row.id)).createdAt).toBe(100)
      expect((yield* activity("new")).createdAt).toBe(115)
      expect((yield* recallAsOf(q))[0]?.record.content).toBe(row.content)
    }).pipe(atTime(100), provideMemory()),
  ))

test("a non-finite timestamp accessor is not read again on the error path", () => {
  let reads = 0
  const request = {
    ...q,
    get at() {
      if (++reads > 1) throw new Error("read twice")
      return Infinity
    },
  }
  return Effect.runPromise(
    Effect.gen(function* () {
      const error = yield* Effect.flip(recallAt(request))
      expect([error._tag, error.reason]).toEqual([
        "InputError",
        "timestamp must be a finite Unix timestamp",
      ])
      expect(reads).toBe(1)
    }).pipe(provideMemory()),
  )
})

test("a suspended read takes the activation timestamp when it commits", async () => {
  const runtime = ManagedRuntime.make(makeTemporalMemory().pipe(Layer.provide(DefaultNoopLlmLayer)))
  try {
    let ms = 100000
    const clock = {
      ...clockAt(ms),
      currentTimeMillis: Effect.sync(() => ms),
      currentTimeMillisUnsafe: () => ms,
    }
    const inject = Effect.provideService(Clock.Clock, clock)
    for (let budget = 8; budget <= 48; budget++) {
      const scope = "interleave-" + budget
      ms = 100000
      await runtime.runPromise(remember({ ...row, namespace: scope }).pipe(inject))
      const op = recallAt({ ...q, namespace: scope }).pipe(inject)
      ms = 101000
      const first = runtime.runPromise(
        op.pipe(Effect.provideService(Scheduler.MaxOpsBeforeYield, budget)),
      )
      ms = 200000
      runtime.runSync(op)
      await first
      const state = await runtime.runPromise(activity(row.id, scope))
      expect([state.activationCount, state.lastActivated]).toEqual([2, 200])
    }
  } finally {
    await runtime.dispose()
  }
})

test("cancellation after another reader observed the commit cannot undo it", async () => {
  const runtime = ManagedRuntime.make(makeTemporalMemory().pipe(Layer.provide(DefaultNoopLlmLayer)))
  try {
    await runtime.runPromise(remember(row).pipe(atTime(100)))
    const queue: Array<() => void> = []
    const scheduler = new Scheduler.MixedScheduler("async", (task) => {
      queue.push(task)
      return () => {}
    })
    scheduler.shouldYield = (fiber) => fiber.currentOpCount >= 9
    const count = () => runtime.runSync(activity(row.id)).activationCount
    const fiber = runtime.runFork(recallAt(q), { scheduler })
    for (let step = 0; step < 100 && count() === 0; step++) {
      const resume = queue.shift()
      if (!resume) throw new Error("scheduler stopped before commit")
      resume()
    }
    expect(count()).toBe(1)
    expect(fiber.pollUnsafe()).toBeUndefined()
    fiber.interruptUnsafe()
    for (const task of queue) task()
    const exit = await Effect.runPromise(Fiber.await(fiber))
    expect(Exit.isFailure(exit) && Cause.hasInterrupts(exit.cause)).toBe(true)
    expect(count()).toBe(1)
  } finally {
    await runtime.dispose()
  }
})

test("a custom asynchronous clock cannot suspend a commit after sampling its timestamp", async () => {
  const runtime = ManagedRuntime.make(makeTemporalMemory().pipe(Layer.provide(DefaultNoopLlmLayer)))
  try {
    await runtime.runPromise(remember(row).pipe(atTime(100)))
    const queue: Array<() => void> = []
    const scheduler = new Scheduler.MixedScheduler("async", (task) => {
      queue.push(task)
      return () => {}
    })
    let ms = 101000
    const clock: Clock.Clock = {
      ...clockAt(ms),
      currentTimeMillisUnsafe: () => ms,
      currentTimeMillis: Effect.gen(function* () {
        const sampled = ms
        yield* Effect.yieldNow
        return sampled
      }),
    }
    const op = recallAt(q).pipe(Effect.provideService(Clock.Clock, clock))
    const first = runtime.runPromise(op, { scheduler })
    // Resolve the asynchronous ranking clock and resume the read at the handoff.
    queue.shift()?.()
    queue.shift()?.()
    ms = 200000
    runtime.runSync(op)
    for (const resume of queue) resume()
    await first
    const state = runtime.runSync(activity(row.id))
    expect([state.activationCount, state.lastActivated]).toStrictEqual([2, 200])
  } finally {
    await runtime.dispose()
  }
})
