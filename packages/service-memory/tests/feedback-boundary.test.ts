import { Clock, Effect, Layer, Option, Scheduler } from "effect"
import { expect, test } from "vite-plus/test"
import {
  DefaultNoopLlmLayer,
  makeTemporalMemory,
  memoryActivity,
  memoryFeedback,
  recallAsOf,
  recallAt,
  recallProvenanceRanked,
  recordFeedback,
  remember,
} from "../src/index.ts"
import { feedbackPatch, feedbackSnapshot } from "../src/feedback.ts"
import { clockAt } from "./clock.ts"

const namespace = "lab"
const id = "entry"
const row = { namespace, id, content: "quartz" }
const q = { namespace, query: row.content, at: 10, limit: 2 }
const provide = (strength = 0.5) =>
  Effect.provide(
    makeTemporalMemory({
      nodes: [{ id, namespace, strength }],
    }).pipe(Layer.provide(DefaultNoopLlmLayer)),
  )
const at = (ms: number) => Effect.provideService(Clock.Clock, clockAt(ms))
const activity = () => Effect.map(memoryActivity(namespace, id), Option.getOrThrow)
const stats = () => Effect.map(memoryFeedback(namespace, id), Option.getOrThrow)
const vote = (useful: boolean) => recordFeedback(namespace, id, useful)
const empty = { positive: 0, negative: 0, net: 0, last: null }

test("the first negative f32 decrement can cross the default recall floor", () =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* remember(row)
      expect(yield* recallAsOf(q)).toHaveLength(1)
      expect(yield* vote(false)).toBe(true)
      expect((yield* activity()).strength).toBe(0.09999999403953552)
      expect(yield* recallAt(q)).toStrictEqual([])
      expect(yield* recallAsOf(q)).toStrictEqual([])
      expect((yield* activity()).activationCount).toBe(0)
      yield* vote(true)
      expect(yield* recallAsOf(q)).toHaveLength(1)
    }).pipe(at(1000), provide(0.25)),
  ))

test("feedback only suppresses strength, including structured activation and shared edges", () =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* remember({ ...row, tags: ["🪐", "🛰"] })
      yield* remember({ namespace, id: "peer", content: "cedar", tags: ["🪐"] })
      const base = yield* activity()
      yield* vote(false)
      const weaker = yield* activity()
      expect(weaker).toStrictEqual({ ...base, strength: 0.3499999940395355 })
      const pair = { ...q, query: "🪐" }
      const single = { ...q, query: "🛰" }
      expect(yield* recallAt(pair)).toHaveLength(2)
      expect(yield* recallAsOf(single)).toHaveLength(1)
      expect(yield* recallProvenanceRanked({ namespace, query: "🪐", limit: 2 })).toHaveLength(2)
      expect(yield* recallAsOf(single)).toHaveLength(2)
      expect(yield* activity()).toMatchObject({ strength: weaker.strength, activationCount: 2 })
      yield* vote(true)
      expect((yield* activity()).strength).toBe(0.44999998807907104)
      yield* recallAt(q)
      expect((yield* activity()).strength).toBe(0.6499999761581421)
    }).pipe(at(1000), provide()),
  ))

test("stats and writes are scoped by exact namespace and have independent snapshots", () =>
  Effect.runPromise(
    Effect.gen(function* () {
      expect(Option.isNone(yield* memoryFeedback(namespace, id))).toBe(true)
      expect(yield* vote(false).pipe(at(Infinity))).toBe(false)
      yield* remember(row)
      yield* remember({ ...row, namespace: "other" })
      const initial = yield* stats()
      expect(initial).toStrictEqual(empty)
      yield* vote(false).pipe(at(1118))
      const before = yield* stats()
      expect(before).toStrictEqual({ positive: 0, negative: 1, net: -1, last: "1.118" })
      Reflect.set(before, "negative", 99)
      yield* vote(true).pipe(at(-1))
      expect(yield* stats()).toStrictEqual({ positive: 1, negative: 1, net: 0, last: "0.000" })
      expect(initial).toStrictEqual(empty)
      expect(Option.getOrThrow(yield* memoryFeedback("other", id))).toStrictEqual(empty)
      expect(yield* recordFeedback(namespace, "other", true)).toBe(false)
    }).pipe(at(0), provide()),
  ))

test("bad keys, clocks and non-boolean votes cannot change state", () =>
  Effect.runPromise(
    Effect.gen(function* () {
      const forged = { ...row, feedbackPositive: 3 }
      expect((yield* Effect.flip(remember(forged)))._tag).toBe("InputError")
      expect(Option.isNone(yield* memoryFeedback(namespace, id))).toBe(true)
      yield* remember(row)
      const start = yield* activity()
      for (const value of [" ", "\ud800"]) {
        expect((yield* Effect.flip(recordFeedback(namespace, value, true)))._tag).toBe("InputError")
        expect((yield* Effect.flip(memoryFeedback(value, id)))._tag).toBe("InputError")
      }
      // @ts-expect-error runtime clients may send a truthy string
      expect((yield* Effect.flip(vote("false")))._tag).toBe("InputError")
      for (const bad of [Infinity, NaN, 253_402_300_800_000])
        expect((yield* Effect.flip(vote(true).pipe(at(bad))))._tag).toBe("StorageError")
      expect(yield* stats()).toStrictEqual(empty)
      expect(yield* activity()).toStrictEqual(start)
    }).pipe(at(0), provide()),
  ))

test("concurrent votes reuse the current row even with frequent scheduler yields", () =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* remember(row)
      const ops = Array.from({ length: 120 }, (_, i) => vote(i % 3 === 0))
      const results = yield* Effect.all(ops, { concurrency: "unbounded" })
      expect(results.every(Boolean)).toBe(true)
      expect(yield* stats()).toStrictEqual({ positive: 40, negative: 80, net: -40, last: "1.000" })
      expect((yield* activity()).activationCount).toBe(0)
    }).pipe(at(1000), provide(), Effect.provideService(Scheduler.MaxOpsBeforeYield, 3)),
  ))

test("a feedback update changes the order on an already indexed corpus", () =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* remember(row)
      yield* remember({ ...row, id: "peer" })
      const read = Effect.map(recallAsOf(q), (hits) => hits.map((hit) => hit.record.id))
      expect(yield* read).toStrictEqual([id, "peer"])
      yield* vote(false)
      expect(yield* read).toStrictEqual(["peer", id])
      yield* vote(true)
      yield* vote(true)
      expect(yield* read).toStrictEqual([id, "peer"])
      expect((yield* activity()).activationCount).toBe(0)
    }).pipe(
      at(0),
      Effect.provide(
        makeTemporalMemory({
          nodes: [
            { id, namespace, strength: 0.55 },
            { id: "peer", namespace, strength: 0.5 },
          ],
        }).pipe(Layer.provide(DefaultNoopLlmLayer)),
      ),
    ),
  ))

test("release counters wrap at u32 and expose the difference as signed i32", () => {
  const top = { strength: 0.5, feedbackPositive: 0xffff_ffff }
  expect(feedbackSnapshot(top).net).toBe(-1)
  expect(feedbackSnapshot(feedbackPatch(top, true, 0))).toStrictEqual({ ...empty, last: "0.000" })
  const min = { strength: 0.5, feedbackPositive: 0x8000_0000, feedbackNegative: 1 }
  expect(feedbackSnapshot(min).net).toBe(0x7fff_ffff)
  const opposite = { strength: 0.5, feedbackNegative: 0xffff_ffff }
  expect(feedbackSnapshot(feedbackPatch(opposite, false, 0)).negative).toBe(0)
})
