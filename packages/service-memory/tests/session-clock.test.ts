import { Clock, Effect, Layer, Option } from "effect"
import { expect, test } from "vite-plus/test"
import golden from "../../../fixtures/golden/phase-2/session-clock.json" with { type: "json" }
import {
  cleanupStaleSessions,
  DefaultNoopLlmLayer,
  makeRecallSession,
  makeTemporalMemory,
} from "../src/index.ts"
import { sessionSeconds } from "../src/session.ts"
import { clockAt } from "./clock.ts"

test("at exactly 1,800,000 ms Rust rounds two of the nine elapsed times above 1,800 seconds", () => {
  const exact = golden.cases.filter((row) => row.input.elapsedMillis === 1_800_000)
  expect(golden.cases).toHaveLength(27)
  expect(exact).toHaveLength(9)
  expect(
    exact.filter((row) => row.expected.expired).map((row) => row.input.startMillis),
  ).toStrictEqual(["1000001", "2147483000004"])
})

test.each(golden.cases)(
  "matches the upstream session clock and cleanup for $name",
  ({ input, expected }) => {
    const start = Number(input.startMillis)
    const end = start + input.elapsedMillis
    expect(sessionSeconds(start)).toBe(expected.last)
    expect(sessionSeconds(end)).toBe(expected.now)
    const visit = makeRecallSession("visit")
    return Effect.runPromise(
      Effect.gen(function* () {
        yield* visit
          .recallAt({ namespace: "lab", query: "quartz", at: 0, limit: 1 })
          .pipe(Effect.provideService(Clock.Clock, clockAt(start)))
        yield* cleanupStaleSessions().pipe(Effect.provideService(Clock.Clock, clockAt(end)))
        expect(Option.isNone(yield* visit.end())).toBe(expected.expired)
      }).pipe(Effect.provide(makeTemporalMemory().pipe(Layer.provide(DefaultNoopLlmLayer)))),
    )
  },
)
