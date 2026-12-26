import { Clock, Effect, Layer, Option } from "effect"
import { expect, test } from "vite-plus/test"
import golden from "../../../fixtures/golden/phase-3/feedback.json" with { type: "json" }
import {
  DefaultNoopLlmLayer,
  makeTemporalMemory,
  memoryActivity,
  memoryFeedback,
  recallAsOf,
  recallAt,
  recordFeedback,
  remember,
} from "../src/index.ts"
import { unixSeconds } from "../src/time.ts"
import { clockAt } from "./clock.ts"

const at = (ms: number) => Effect.provideService(Clock.Clock, clockAt(ms))

for (const { name, input, expected } of golden.cases) {
  test("Rust feedback and activation — " + name, () => {
    const { namespace, content, strength, steps } = input
    const id = "entry"
    const layer = makeTemporalMemory({
      nodes: [{ namespace, id, strength }],
      expandConnections: false,
      trust: { recencyBoostMax: 0 },
    }).pipe(Layer.provide(DefaultNoopLlmLayer))
    const snapshot = Effect.gen(function* () {
      return {
        activity: Option.getOrThrow(yield* memoryActivity(namespace, id)),
        feedback: Option.getOrThrow(yield* memoryFeedback(namespace, id)),
      }
    })
    return Effect.runPromise(
      Effect.gen(function* () {
        yield* remember({ namespace, id, content }).pipe(at(0))
        expect(yield* snapshot).toStrictEqual(expected.initial)
        expect(steps).toHaveLength(expected.steps.length)
        for (const [index, { action, ms }] of steps.entries()) {
          const request = { namespace, query: content, at: unixSeconds(ms), limit: 1 }
          let result: boolean | readonly number[]
          if (action === "positive" || action === "negative") {
            result = yield* recordFeedback(namespace, id, action === "positive").pipe(at(ms))
          } else if (action === "asOf" || action === "at") {
            const read = action === "at" ? recallAt : recallAsOf
            const hits = yield* read(request).pipe(at(ms))
            for (const hit of hits) expect(hit.record.id).toBe(id)
            result = hits.map(({ score }) => score)
          } else throw new Error("unknown feedback fixture action")
          expect({ ...(yield* snapshot), result }).toStrictEqual(expected.steps[index])
        }
      }).pipe(Effect.provide(layer)),
    )
  })
}
