import { Clock, Effect, Layer, Option } from "effect"
import { expect, test } from "vite-plus/test"
import golden from "../../../fixtures/golden/phase-2/temporal-clock.json" with { type: "json" }
import {
  DefaultNoopLlmLayer,
  makeTemporalMemory,
  memoryActivity,
  memoryWriteStamp,
  recallAsOf,
  recallAt,
  recallProvenanceRanked,
  remember,
} from "../src/index.ts"
import { clockAt } from "./clock.ts"

const atMillis = (ms: string) => Effect.provideService(Clock.Clock, clockAt(Number(ms)))

test("the live Rust clock has counterexamples in both directions and an exact control", () => {
  expect(golden.cases).toHaveLength(13)
  const open = golden.cases.filter(({ input }) => input.written !== "0")
  expect(
    open
      .slice(0, 3)
      .map(({ input, expected }) => [
        input.written,
        expected.initial.createdAt,
        expected.steps.map(({ system }) => system.length),
      ]),
  ).toStrictEqual([
    ["1118", 1.1179999999999999, [0, 1, 1, 1]],
    ["1128", 1.1280000000000001, [0, 1, 0, 1]],
    ["1347", 1.347, [0, 1, 1, 1]],
  ])
})

test.each(golden.cases)(
  "matches live Rust timestamps, scores and visibility for $name",
  ({ input, expected }) => {
    const { namespace, content, written, read, validFrom, validUntil, times } = input
    const id = "entry"
    const row = {
      id,
      namespace,
      content,
      ...(validFrom === null ? {} : { validFrom }),
      ...(validUntil === null ? {} : { validUntil }),
    }
    const request = { namespace, query: content, limit: 1 }
    const layer = makeTemporalMemory({ expandConnections: false, trust: { recencyBoostMax: 0 } })
    const activity = Effect.map(memoryActivity(namespace, id), Option.getOrThrow)
    return Effect.runPromise(
      Effect.gen(function* () {
        yield* remember(row).pipe(atMillis(written))
        const initial = yield* activity
        const steps = []
        for (const at of times) {
          const before = yield* activity
          const business = yield* recallAsOf({ ...request, at })
          expect(yield* activity).toStrictEqual(before)
          const system = yield* recallAt({ ...request, at })
          steps.push({
            business: business.map((hit) => hit.score),
            system: system.map((hit) => hit.score),
            activity: yield* activity,
          })
        }
        const page = yield* recallProvenanceRanked(request)
        const ranked = page.map(({ score, baseScore, kind }) => ({ score, baseScore, kind }))
        expect({ initial, steps, ranked, final: yield* activity }).toStrictEqual(expected)
      }).pipe(atMillis(read), Effect.provide(layer.pipe(Layer.provide(DefaultNoopLlmLayer)))),
    )
  },
)

test("millisecond write stamps do not pass back through rounded Unix seconds", () =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* remember({ id: "entry", namespace: "lab", content: "quartz" })
      const stamp = Option.getOrThrow(yield* memoryWriteStamp("lab", "entry"))
      expect(stamp.timestamp).toBe("1970-01-01T00:00:01.118+00:00")
    }).pipe(
      atMillis("1118"),
      Effect.provide(makeTemporalMemory({ write: {} }).pipe(Layer.provide(DefaultNoopLlmLayer))),
    ),
  ))
