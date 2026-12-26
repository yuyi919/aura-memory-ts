import { Clock, Effect } from "effect"
import { expect, test } from "vite-plus/test"
import calendar from "../../../fixtures/golden/phase-4/semantic-temporal.json" with { type: "json" }
import weights from "../../../fixtures/golden/phase-4/semantic-recency.json" with { type: "json" }
import { resolveTemporal, temporalRecencyWeight } from "../src/index.ts"
import { temporalPatternCount } from "../src/semantic-temporal.ts"
import { clockAt } from "./clock.ts"

test("all default temporal patterns are registered", () => {
  expect(temporalPatternCount).toBe(calendar.patternCount)
  expect(temporalPatternCount === 0).toBe(calendar.empty)
})

for (const { name, input, expected } of calendar.cases) {
  test("Rust relative calendar — " + name, () => {
    const instant = Date.parse(input.today + "T12:00:00Z")
    const observed = Effect.runSync(
      resolveTemporal(input.text).pipe(Effect.provideService(Clock.Clock, clockAt(instant))),
    )
    expect(observed).toStrictEqual({ today: input.today, ...expected })
  })
}

for (const { name, input, expected } of weights.cases) {
  test("Rust day recency — " + name, () => {
    const weight = temporalRecencyWeight(input.date, input.today, input.halfLifeDays)
    expect(weight).toBe(expected.weight)
    const bits = new DataView(new ArrayBuffer(8))
    bits.setFloat64(0, weight)
    expect(bits.getBigUint64(0).toString(16).padStart(16, "0")).toBe(expected.bits)
  })
}
