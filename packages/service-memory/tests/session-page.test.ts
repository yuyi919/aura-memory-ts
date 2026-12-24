import {
  Cause,
  Clock,
  Deferred,
  Effect,
  Exit,
  Fiber,
  Layer,
  ManagedRuntime,
  Option,
  Scheduler,
} from "effect"
import { expect, test } from "vite-plus/test"
import pages from "../../../fixtures/golden/phase-2/session-page.json" with { type: "json" }
import {
  cleanupStaleSessions,
  DefaultNoopLlmLayer,
  LLM,
  makeRecallSession,
  makeTemporalMemory,
  memoryActivity,
  recallAsOf,
  recallAt,
  recallProvenanceRanked,
  remember,
} from "../src/index.ts"
import { clockAt } from "./clock.ts"

const atMillis = (time: number) => Effect.provideService(Clock.Clock, clockAt(time))
const layer = (options: Parameters<typeof makeTemporalMemory>[0] = {}) =>
  makeTemporalMemory(options).pipe(Layer.provide(DefaultNoopLlmLayer))

test("Rust public API samples include base top ten and later reads of session-only links", () => {
  expect(pages.cases).toHaveLength(3)
  let ends = 0
  let reads = 0
  let hits = 0
  for (const { expected } of pages.cases) {
    for (const step of expected.steps) {
      if ("hits" in step) {
        reads++
        hits += step.hits.length
      } else ends++
    }
  }
  expect({ ends, reads, hits }).toEqual({ ends: 12, reads: 19, hits: 59 })
})

test.each(pages.cases)(
  "matches all Rust page transitions, counts and end statistics for $name",
  ({ input, expected }) => {
    const {
      documents,
      namespace,
      sessionId,
      at,
      steps,
      minStrength,
      expandConnections,
      recencyBoostMax,
    } = input
    const nodes = documents.map(({ id, sourceType }) => ({
      id,
      namespace,
      provenance: { sourceType },
    }))
    const session = makeRecallSession(sessionId)
    return Effect.runPromise(
      Effect.gen(function* () {
        for (const { id, content } of documents) yield* remember({ id, namespace, content })
        const actual = []
        for (const step of steps) {
          let result
          if (step.kind === "end") {
            const stats = Option.getOrUndefined(yield* session.end())
            result = {
              stats: stats
                ? {
                    session_records: stats.sessionRecords,
                    pairs_strengthened: stats.pairsStrengthened,
                  }
                : {},
            }
          } else {
            if (!("query" in step) || !step.query || !step.limit) throw new Error("missing query")
            const request = { namespace, query: step.query, limit: step.limit }
            if (step.kind === "ranked") {
              const hits = yield* session.recallProvenanceRanked(request)
              result = {
                hits: hits.map(({ record, score, baseScore, kind }) => ({
                  id: record.id,
                  score,
                  baseScore,
                  kind,
                })),
              }
            } else {
              const read = step.kind === "at" ? session.recallAt : recallAsOf
              const hits = yield* read({ ...request, at })
              result = { hits: hits.map(({ record, score }) => ({ id: record.id, score })) }
            }
          }
          const activationCounts: Record<string, number> = {}
          for (const { id } of documents) {
            activationCounts[id] = Option.getOrThrow(
              yield* memoryActivity(namespace, id),
            ).activationCount
          }
          actual.push({ ...result, activationCounts })
        }
        expect(actual).toStrictEqual(expected.steps)
      }).pipe(
        atMillis(1_700_000_000_000),
        Effect.provide(
          layer({ nodes, minStrength, expandConnections, trust: { recencyBoostMax } }),
        ),
      ),
    )
  },
)

const namespace = "lab"
const row = { namespace, id: "a", content: "quartz" }
const q = { namespace, query: row.content, limit: 1, at: 100 }
const query = { namespace, query: row.content, limit: 1 }
const one = { sessionRecords: 1, pairsStrengthened: 0 }
const zero = { sessionRecords: 0, pairsStrengthened: 0 }

test("session IDs are explicit strings and a new facade with the same key sees the same buffer", () => {
  expect(() => makeRecallSession("\ud800")).toThrow(RangeError)
  // @ts-expect-error the session is explicit
  expect(() => makeRecallSession(null)).toThrow(RangeError)
  return Effect.runPromise(
    Effect.gen(function* () {
      yield* remember(row)
      const empty = makeRecallSession("")
      const other = makeRecallSession(" ")
      yield* recallAt(q)
      yield* recallProvenanceRanked(query)
      expect(Option.isNone(yield* empty.end())).toBe(true)
      yield* empty.recallAt(q)
      yield* other.recallProvenanceRanked({ ...query, query: "🪐" })
      expect(Option.getOrThrow(yield* makeRecallSession("").end())).toStrictEqual(one)
      expect(Option.isNone(yield* empty.end())).toBe(true)
      expect(Option.getOrThrow(yield* other.end())).toStrictEqual(zero)
    }).pipe(atMillis(100_000), Effect.provide(layer())),
  )
})

test("two namespaces may share record IDs and a session without cross-scope activation", () => {
  const session = makeRecallSession("shared")
  const read = Effect.gen(function* () {
    expect(Option.isNone(yield* session.end())).toBe(true)
    for (const scope of ["lab", "other"]) {
      yield* remember({ ...row, namespace: scope })
      yield* remember({ ...row, id: "b", content: "pine", namespace: scope })
      yield* session.recallAt({ ...q, namespace: scope })
    }
    yield* session.recallAt({ ...q, query: "pine" })
    expect(Option.getOrThrow(yield* session.end())).toStrictEqual({
      sessionRecords: 3,
      pairsStrengthened: 1,
    })
    yield* session.recallAt(q)
  })
  const run = read.pipe(atMillis(100_000), Effect.provide(layer()))
  return Effect.runPromise(Effect.andThen(run, run))
})

test("failed reads and bad clocks cannot create a session or consume a live buffer", () =>
  Effect.runPromise(
    Effect.gen(function* () {
      const session = makeRecallSession("failed")
      yield* remember(row)
      expect((yield* Effect.flip(session.recallAt({ ...q, limit: 0 })))._tag).toBe("InputError")
      expect(
        (yield* Effect.flip(session.recallProvenanceRanked({ ...query, query: "" })))._tag,
      ).toBe("InputError")
      // Trust scoring needs a finite timestamp. An out-of-range but finite
      // value reaches the separate write-time date guard in activation.
      expect((yield* Effect.flip(session.recallAt(q).pipe(atMillis(NaN))))._tag).toBe(
        "AlgorithmError",
      )
      expect((yield* Effect.flip(session.recallAt(q).pipe(atMillis(1e18))))._tag).toBe(
        "StorageError",
      )
      expect(Option.isNone(yield* session.end())).toBe(true)
      yield* session.recallAt(q)
      expect((yield* Effect.flip(cleanupStaleSessions().pipe(atMillis(NaN))))._tag).toBe(
        "StorageError",
      )
      expect(Option.getOrThrow(yield* session.end())).toStrictEqual(one)
    }).pipe(atMillis(100_000), Effect.provide(layer())),
  ))

test("cleanup uses commit time, includes empty refreshes and observes a strict 1800-second cutoff", () =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* remember(row)
      const expired = makeRecallSession("expired")
      const refreshed = makeRecallSession("refreshed")
      const boundary = makeRecallSession("boundary")
      for (const session of [expired, refreshed, boundary]) yield* session.recallAt(q)
      yield* cleanupStaleSessions().pipe(atMillis(1_900_000))
      expect(Option.getOrThrow(yield* boundary.end())).toStrictEqual(one)
      yield* refreshed.recallAt({ ...q, query: "🪐" }).pipe(atMillis(1_900_001))
      yield* cleanupStaleSessions().pipe(atMillis(1_900_001))
      expect(Option.isNone(yield* expired.end())).toBe(true)
      expect(Option.getOrThrow(yield* refreshed.end())).toStrictEqual(one)
    }).pipe(atMillis(100_000), Effect.provide(layer())),
  ))

test("interruption before commit cannot leave a partial session and concurrent end has one winner", async () => {
  let interrupt = true
  const model = Layer.succeed(LLM, {
    embed: (_text, kind) =>
      kind === "query" && interrupt
        ? Effect.interrupt
        : Effect.yieldNow.pipe(Effect.as(Option.some([1]))),
  })
  const runtime = ManagedRuntime.make(makeTemporalMemory().pipe(Layer.provide(model)))
  const session = makeRecallSession("concurrent")
  const read = session.recallAt(q).pipe(atMillis(100_000))
  try {
    await runtime.runPromise(remember(row).pipe(atMillis(100_000)))
    const exit = await runtime.runPromiseExit(read)
    expect(Exit.isFailure(exit) && Cause.hasInterrupts(exit.cause)).toBe(true)
    expect(Option.isNone(await runtime.runPromise(session.end()))).toBe(true)
    interrupt = false
    for (const budget of [8, 16, 32, 64]) {
      const pending = runtime.runFork(
        read.pipe(Effect.provideService(Scheduler.MaxOpsBeforeYield, budget)),
      )
      pending.interruptUnsafe()
      const result = await Effect.runPromise(Fiber.await(pending))
      expect(Exit.isFailure(result) && Cause.hasInterrupts(result.cause)).toBe(true)
      expect(Option.isNone(await runtime.runPromise(session.end()))).toBe(true)
    }
    const results = await Promise.all(Array.from({ length: 6 }, () => runtime.runPromise(read)))
    for (const page of results) expect(page[0]?.record.id).toBe(row.id)
    expect(
      Option.getOrThrow(await runtime.runPromise(memoryActivity(namespace, row.id)))
        .activationCount,
    ).toBe(6)
    const ends = await Promise.all(
      Array.from({ length: 3 }, () => runtime.runPromise(session.end())),
    )
    expect(ends.filter(Option.isSome).map(Option.getOrThrow)).toStrictEqual([one])
  } finally {
    await runtime.dispose()
  }
})

test("an in-flight model call joins the buffer open at activation, never an already closed visit", async () => {
  const entered = Deferred.makeUnsafe<void>()
  const release = Deferred.makeUnsafe<void>()
  const model = Layer.succeed(LLM, {
    embed: (_text, kind) =>
      kind === "document"
        ? Effect.succeed(Option.some([1]))
        : Deferred.succeed(entered, undefined).pipe(
            Effect.andThen(Deferred.await(release)),
            Effect.as(Option.some([1])),
          ),
  })
  const runtime = ManagedRuntime.make(makeTemporalMemory().pipe(Layer.provide(model)))
  const visit = makeRecallSession("reuse")
  try {
    // An empty read opens a buffer. There are no vectors yet.
    await runtime.runPromise(visit.recallAt(q).pipe(atMillis(100_000)))
    await runtime.runPromise(remember(row).pipe(atMillis(100_000)))
    const reading = runtime.runFork(visit.recallAt(q).pipe(atMillis(2_000_000)))
    await Effect.runPromise(Deferred.await(entered))
    expect(Option.getOrThrow(await runtime.runPromise(visit.end()))).toStrictEqual(zero)
    await Effect.runPromise(Deferred.succeed(release, undefined))
    const page = await Effect.runPromise(Fiber.join(reading))
    expect(page[0]?.record.id).toBe("a")
    await runtime.runPromise(cleanupStaleSessions().pipe(atMillis(3_800_000)))
    expect(Option.getOrThrow(await runtime.runPromise(visit.end()))).toStrictEqual(one)
  } finally {
    await Effect.runPromise(Deferred.succeed(release, undefined))
    await runtime.dispose()
  }
})

test("an external query cannot forge a session or silently attach to a different key", () =>
  Effect.runPromise(
    Effect.gen(function* () {
      const visit = makeRecallSession("trusted")
      const injected = { ...q, sessionId: "trusted" }
      const ranked = { ...query, sessionId: "other" }
      yield* remember(row)
      expect((yield* Effect.flip(recallAt(injected)))._tag).toBe("InputError")
      expect((yield* Effect.flip(visit.recallProvenanceRanked(ranked)))._tag).toBe("InputError")
      expect(Option.isNone(yield* visit.end())).toBe(true)
      expect(Option.isNone(yield* makeRecallSession("other").end())).toBe(true)
      expect(Option.getOrThrow(yield* memoryActivity(namespace, row.id)).activationCount).toBe(0)
    }).pipe(atMillis(100_000), Effect.provide(layer())),
  ))
