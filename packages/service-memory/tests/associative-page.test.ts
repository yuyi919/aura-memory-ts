import { Cause, Clock, Effect, Exit, Layer, ManagedRuntime, Option } from "effect"
import { expect, test } from "vite-plus/test"
import pages from "../../../fixtures/golden/phase-2/associative-page.json" with { type: "json" }
import {
  DefaultNoopLlmLayer,
  LLM,
  makeRecallSession,
  makeTemporalMemory,
  memoryActivity,
  recallAsOf,
  remember,
  type Hit,
  type TemporalMemoryOptions,
} from "../src/index.ts"
import { clockAt } from "./clock.ts"

const fixed = Effect.provideService(Clock.Clock, clockAt(1_700_000_000_000))
const provide = (options: TemporalMemoryOptions) =>
  Effect.provide(makeTemporalMemory(options).pipe(Layer.provide(DefaultNoopLlmLayer)))
const matches = (hits: readonly Hit[]) =>
  hits.map(({ record, score }) => ({ id: record.id, score }))
const lab = "lab"
const a = { namespace: lab, id: "a", content: "quartz", tags: ["bond"] }
const b = { namespace: lab, id: "b", content: "pine", tags: ["bond"] }
const q = { namespace: lab, at: 7_000_000_000, query: "quartz", limit: 2 }
const config = { associateByTags: true, trust: { recencyBoostMax: 0 }, minStrength: 0 }

test("Rust query samples distinguish newly linked neighbors from independent direct hits", () => {
  const expected = pages.cases.map((row) => row.expected.pages).flat()
  expect(pages.cases).toHaveLength(2)
  expect(expected).toHaveLength(6)
  expect(expected.map((page) => page.direct).flat()).toHaveLength(7)
  expect(expected.map((page) => page.expanded).flat()).toHaveLength(10)
})

test.each(pages.cases)(
  "replays all actual Aura queries with and without tag links for $name",
  async ({ input, expected }) => {
    const { documents, queries, at, minStrength, recencyBoostMax } = input
    for (const options of [
      {},
      { associateByTags: false },
      { associateByTags: true, expandConnections: false },
      { associateByTags: true },
    ]) {
      const expand = options.associateByTags === true && options.expandConnections !== false
      await Effect.runPromise(
        Effect.gen(function* () {
          for (const record of documents) yield* remember(record)
          const actual = []
          for (const query of queries) actual.push(matches(yield* recallAsOf({ ...query, at })))
          expect(actual).toStrictEqual(
            expected.pages.map((page) => (expand ? page.expanded : page.direct)),
          )
          for (const { id, namespace } of documents)
            expect(Option.getOrThrow(yield* memoryActivity(namespace, id)).activationCount).toBe(0)
        }).pipe(fixed, provide({ ...options, trust: { recencyBoostMax }, minStrength })),
      )
    }
  },
)

test("duplicate and invalid writes cannot invent edges for an untagged record", () =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* remember({ id: a.id, namespace: lab, content: a.content })
      expect((yield* Effect.flip(remember(a)))._tag).toBe("StorageError")
      expect((yield* Effect.flip(remember({ ...a, id: "future", content: "" })))._tag).toBe(
        "InputError",
      )
      yield* remember(b)
      yield* remember({ ...a, id: "future", tags: [], content: "wool" })
      expect((yield* recallAsOf(q)).map((h) => h.record.id)).toStrictEqual(["a"])
      expect((yield* recallAsOf({ ...q, query: "pine" })).map((h) => h.record.id)).toStrictEqual([
        "b",
      ])
    }).pipe(fixed, provide(config)),
  ))

test("a failed optional provider after commit still leaves the record and both edges visible", async () => {
  const provider = Layer.succeed(LLM, {
    embed: (text, kind) =>
      kind === "document" && text === b.content ? Effect.interrupt : Effect.succeed(Option.none()),
  })
  const runtime = ManagedRuntime.make(makeTemporalMemory(config).pipe(Layer.provide(provider)))
  try {
    await runtime.runPromise(remember(a).pipe(fixed))
    const exit = await runtime.runPromiseExit(remember(b).pipe(fixed))
    expect(Exit.isFailure(exit) && Cause.hasInterrupts(exit.cause)).toBe(true)
    for (const [query, ids] of [
      ["quartz", ["a", "b"]],
      ["pine", ["b", "a"]],
    ] as const) {
      const hits = await runtime.runPromise(recallAsOf({ ...q, query }).pipe(fixed))
      expect(hits.map((h) => h.record.id)).toStrictEqual(ids)
    }
  } finally {
    await runtime.dispose()
  }
})

test("only visible targets can expand and sessions strengthen the current association", () =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* remember(a)
      yield* remember({ ...b, validFrom: 200 })
      expect((yield* recallAsOf({ ...q, at: 199 })).map((hit) => hit.record.id)).toStrictEqual([
        "a",
      ])
      const initial = yield* recallAsOf(q)
      expect(initial.map((hit) => hit.record.id)).toStrictEqual(["a", "b"])
      const session = makeRecallSession("followup")
      for (const query of ["quartz", "pine"]) yield* session.recallAt({ ...q, query, limit: 1 })
      expect(Option.getOrThrow(yield* session.end())).toStrictEqual({
        sessionRecords: 2,
        pairsStrengthened: 1,
      })
      const after = yield* recallAsOf(q)
      expect(after[1]?.record.id).toBe("b")
      expect(after[1]?.score).toBeGreaterThan(initial[1]?.score ?? Infinity)
    }).pipe(fixed, provide(config)),
  ))

test("every acquisition has fresh tag postings and configuration is read only once", async () => {
  const options = { ...config }
  const instance = makeTemporalMemory(options).pipe(Layer.provide(DefaultNoopLlmLayer))
  options.associateByTags = false
  for (const tagged of [true, false]) {
    await Effect.runPromise(
      Effect.gen(function* () {
        yield* remember(tagged ? a : { ...a, tags: [] })
        yield* remember(b)
        expect((yield* recallAsOf(q)).map((hit) => hit.record.id)).toEqual(
          tagged ? ["a", "b"] : ["a"],
        )
      }).pipe(fixed, Effect.provide(instance)),
    )
  }
  // @ts-expect-error strings must not opt an instance into tag associations
  expect(() => makeTemporalMemory({ associateByTags: "true" })).toThrow(RangeError)
})

test("accepted tag links replace trusted seed weights in both directions only when enabled", async () => {
  const seed = [
    { namespace: lab, id: "a", connections: [{ id: "b", weight: 0.95 }] },
    { namespace: lab, id: "b", connections: [{ id: "a", weight: 0.95 }] },
  ]
  const scores = (options: TemporalMemoryOptions) =>
    Effect.runPromise(
      Effect.gen(function* () {
        yield* remember(a)
        yield* remember(b)
        const result = []
        for (const query of [a.content, b.content]) {
          const hits = yield* recallAsOf({ ...q, query })
          expect(hits).toHaveLength(2)
          result.push(hits[1]?.score)
        }
        return result
      }).pipe(fixed, provide({ ...config, ...options })),
    )
  const byTag = await scores({})
  const both = await scores({ nodes: seed })
  const bySeed = await scores({ nodes: seed, associateByTags: false })
  expect(both).toStrictEqual(byTag)
  expect(both[0]).toBeLessThan(bySeed[0] ?? -Infinity)
  expect(both[1]).toBeLessThan(bySeed[1] ?? -Infinity)
  expect(seed.map((node) => node.connections[0]?.weight)).toEqual([0.95, 0.95])
})

test("a rejected clock sample cannot increment the global population at the 20-record cutoff", () =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* remember(a)
      for (let i = 0; i < 18; i++) {
        yield* remember({
          namespace: "other",
          id: String(i),
          content: "wool",
          tags: i < 9 ? ["bond"] : [],
        })
      }
      // A spurious 20th record would make the shared tag common (11 > 20/2).
      const rejected = remember({ ...b, id: "rejected", tags: [] }).pipe(
        Effect.provideService(Clock.Clock, clockAt(Number.NaN)),
      )
      expect((yield* Effect.flip(rejected))._tag).toBe("StorageError")
      expect(Option.isNone(yield* memoryActivity(lab, "rejected"))).toBe(true)
      yield* remember(b)
      expect((yield* recallAsOf(q)).map((hit) => hit.record.id)).toEqual(["a", "b"])
    }).pipe(fixed, provide(config)),
  ))
