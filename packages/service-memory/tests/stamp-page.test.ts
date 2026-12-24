import { Clock, Effect, Layer, Option } from "effect"
import { expect, test } from "vite-plus/test"
import corpus from "../../../fixtures/golden/phase-2/stamp-page.json" with { type: "json" }
import {
  DefaultNoopLlmLayer,
  makeTemporalMemory,
  memoryWriteStamp,
  recallProvenanceRanked,
  remember,
  recallAsOf,
  memoryActivity,
  type TemporalMemoryOptions,
} from "../src/index.ts"
import { clockAt } from "./clock.ts"

const ms = 1_700_000_000_125
const fixed = Effect.provideService(Clock.Clock, clockAt(ms))
const now = "2023-11-14T22:13:20.125+00:00"
const provide = (settings: TemporalMemoryOptions) =>
  Effect.provide(makeTemporalMemory(settings).pipe(Layer.provide(DefaultNoopLlmLayer)))

test("16 Rust pages by channel capture the stored record, source type and resulting page", () => {
  expect(corpus.cases).toHaveLength(16)
  expect(corpus.cases.map(({ expected }) => expected.stored).flat()).toHaveLength(48)
  expect(corpus.cases.map(({ expected }) => expected.ranked).flat()).toHaveLength(48)
})

test.each(corpus.cases)(
  "matches store_with_channel, get and recall_provenance_ranked for $name",
  ({ input, expected }) => {
    const {
      namespace,
      documents,
      channel,
      sourceType,
      sourceTrust,
      query,
      limit,
      minStrength,
      expandConnections,
      recencyBoostMax,
    } = input
    const write = {
      ...(channel === null ? {} : { channel }),
      ...(sourceTrust === null
        ? {}
        : { sourceTrust: new Map([[sourceTrust.source, sourceTrust.weight]]) }),
    }
    const nodes =
      sourceType === null
        ? []
        : documents.map(({ id }) => ({ namespace, id, provenance: { sourceType } }))
    return Effect.runPromise(
      Effect.gen(function* () {
        const stored = []
        for (const doc of documents) {
          const row = { ...doc, namespace }
          expect(yield* remember(row)).toStrictEqual(row)
          const stamp = Option.getOrThrow(yield* memoryWriteStamp(namespace, doc.id))
          const { verified, trustScoreText, timestamp, channel, ...rest } = stamp
          expect(timestamp).toBe(now)
          stored.push({
            ...rest,
            id: doc.id,
            verified: String(verified),
            trustScore: trustScoreText,
            channel: channel ?? null,
          })
        }
        expect(stored).toStrictEqual(expected.stored)
        const ranked = yield* recallProvenanceRanked({ namespace, query, limit })
        expect(ranked.map(({ record, ...detail }) => ({ id: record.id, ...detail }))).toStrictEqual(
          expected.ranked,
        )
        for (const { id } of documents) {
          expect(Option.getOrThrow(yield* memoryWriteStamp(namespace, id)).timestamp).toBe(now)
          expect(Option.getOrThrow(yield* memoryActivity(namespace, id)).activationCount).toBe(1)
        }
      }).pipe(
        fixed,
        provide({ write, nodes, minStrength, expandConnections, trust: { recencyBoostMax } }),
      ),
    )
  },
)

const row = { namespace: "lab", id: "x", content: "quartz" }
const stamp = memoryWriteStamp(row.namespace, row.id)

test("channel stamping is opt-in, and the default and the explicit empty policy rank alike", async () => {
  const run = (options: TemporalMemoryOptions) =>
    Effect.runPromise(
      Effect.gen(function* () {
        yield* remember(row)
        const ranked = yield* recallAsOf({
          namespace: row.namespace,
          query: row.content,
          at: ms / 1000,
          limit: 1,
        })
        return { ranked, initial: yield* stamp }
      }).pipe(fixed, provide(options)),
    )
  const base = await run({})
  const enabled = await run({ write: {} })
  expect(Option.isNone(base.initial)).toBe(true)
  expect(Option.getOrThrow(enabled.initial).sourceType).toBe("recorded")
  expect(enabled.ranked).toStrictEqual(base.ranked)
})

test("write authority belongs to the Layer, including as an immutable snapshot", () => {
  const sources = new Map([["user-voice", 0.125]])
  const stableTags = new Set(["lab-only"])
  let reads = 0
  const write = {
    get channel() {
      reads++
      return "voice"
    },
    sourceTrust: sources,
    stableTags,
  }
  Object.defineProperty(write, "channel", { enumerable: false })
  const attach = provide({ write })
  sources.set("user-voice", 1)
  stableTags.clear()
  return Effect.runPromise(
    Effect.gen(function* () {
      for (const invalid of [
        { channel: "user-confirmed" },
        { metadata: { source: "system" } },
        { trusted: true },
        { trustScore: 1 },
        { sourceType: "recorded" },
        { timestamp: now },
        { verified: true },
        { volatility: "stable" },
        { write: { channel: "voice" } },
        { stamp: { source: "user-worker" } },
      ]) {
        expect((yield* Effect.flip(remember({ ...row, ...invalid })))._tag).toBe("InputError")
        expect(Option.isNone(yield* stamp)).toBe(true)
      }
      yield* remember({ ...row, tags: ["cache", "lab-only"] })
      const snapshot = Option.getOrThrow(yield* stamp)
      const expected = {
        source: "user-voice",
        sourceType: "recorded",
        channel: "voice",
        verified: true,
        trustScoreText: "0.12",
        volatility: "stable",
        timestamp: now,
      }
      expect(snapshot).toStrictEqual(expected)
      Object.assign(snapshot, { source: "mutated", timestamp: "after" })
      expect((yield* Effect.flip(remember(row)))._tag).toBe("StorageError")
      expect(Option.getOrThrow(yield* stamp)).toStrictEqual(expected)
      expect(Option.isNone(yield* memoryWriteStamp("other", row.id))).toBe(true)
      expect(reads).toBe(1)
    }).pipe(fixed, attach),
  )
})

test("event time is checked at write with sub-millisecond precision, never on the next activation", () => {
  const nodes = [
    { namespace: "lab", id: "x", provenance: { timestamp: "2023-11-14T22:13:20.125000001Z" } },
    { namespace: "other", id: "x", provenance: { timestamp: "2023-11-14T22:13:20.124999999Z" } },
  ]
  return Effect.runPromise(
    Effect.gen(function* () {
      yield* remember(row)
      yield* remember({ ...row, namespace: "other" })
      expect(Option.getOrThrow(yield* stamp).timestamp).toBe(now)
      expect(Option.getOrThrow(yield* memoryWriteStamp("other", "x")).timestamp).toBe(
        "2023-11-14T22:13:20.124999999Z",
      )
      yield* recallProvenanceRanked({ namespace: "lab", query: row.content, limit: 1 }).pipe(
        Effect.provideService(Clock.Clock, clockAt(ms + 3600000)),
      )
      expect(Option.getOrThrow(yield* stamp).timestamp).toBe(now)
    }).pipe(fixed, provide({ write: { channel: "system" }, nodes })),
  )
})

test("an invalid clock cannot publish either the record or the stamp", () =>
  Effect.runPromise(
    Effect.gen(function* () {
      for (const value of [Number.NaN, Infinity, 253_402_300_800_000]) {
        const rejected = yield* Effect.flip(
          remember(row).pipe(Effect.provideService(Clock.Clock, clockAt(value))),
        )
        expect(rejected._tag).toBe("StorageError")
        expect(Option.isNone(yield* stamp)).toBe(true)
      }
      yield* remember(row)
      expect(Option.getOrThrow(yield* stamp).timestamp).toBe(now)
      expect((yield* Effect.flip(memoryWriteStamp("", row.id)))._tag).toBe("InputError")
      expect((yield* Effect.flip(memoryWriteStamp(row.namespace, "\udfff")))._tag).toBe(
        "InputError",
      )
    }).pipe(fixed, provide({ write: {} })),
  ))

test("conflicting sources, invalid text, invalid weights and unrecognized source types fail at construction", () => {
  for (const provenance of [
    { source: "user-voice" },
    { channel: "telegram" },
    { trustScore: 0.9 },
    { createdAt: now },
    { sourceType: "USER" },
  ]) {
    expect(() =>
      makeTemporalMemory({ write: {}, nodes: [{ namespace: "lab", id: "x", provenance }] }),
    ).toThrow(RangeError)
  }
  for (const score of [-0.1, 1.1, NaN, Infinity]) {
    expect(() =>
      makeTemporalMemory({ write: { sourceTrust: new Map([["worker", score]]) } }),
    ).toThrow(RangeError)
  }
  for (const write of [
    { channel: "\udc00" },
    { stableTags: new Set(["bad\ud800"]) },
    { sourceTrust: new Map([["\ud800", 1]]) },
  ]) {
    expect(() => makeTemporalMemory({ write })).toThrow(RangeError)
  }
})
