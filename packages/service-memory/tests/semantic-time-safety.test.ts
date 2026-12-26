import { Clock, Effect } from "effect"
import { expect, test } from "vite-plus/test"
import source from "../../../fixtures/golden/phase-4/semantic-recency.json" with { type: "json" }
import { resolveTemporal, temporalRecencyWeight } from "../src/index.ts"
import { clockAt } from "./clock.ts"

const anchor = Date.parse("2024-02-29T00:00:00Z")
const fixed = (text: string, ms = anchor, offset = 0) =>
  Effect.runSync(
    resolveTemporal(text, offset).pipe(Effect.provideService(Clock.Clock, clockAt(ms))),
  )

test("resolving text, extracted date and range uses one injected clock reading per run", () => {
  let reads = 0
  const clock = {
    ...clockAt(0),
    currentTimeMillis: Effect.sync(() => anchor - 1 + reads++),
  }
  const run = resolveTemporal("now, this week").pipe(Effect.provideService(Clock.Clock, clock))
  expect(reads).toBe(0)
  for (const day of ["2024-02-28", "2024-02-29"]) {
    const value = Effect.runSync(run)
    expect(value.today).toBe(day)
    expect(value.date).toBe(day)
    expect(value.resolved.endsWith(" to " + day)).toBe(true)
    expect(value.dates.at(-1)).toBe(day)
  }
  expect(reads).toBe(2)
})

test("UTC offsets, fractional milliseconds and the non-leap century are explicit", () => {
  expect(fixed("tomorrow", anchor, -1).resolved).toBe("2024-02-29")
  expect(fixed("today", anchor - 1, 1).date).toBe("2024-02-29")
  expect(fixed("today", -0.25).date).toBe("1969-12-31")
  expect(fixed("yesterday", Date.parse("2100-03-01T03:00:00Z")).date).toBe("2100-02-28")
  expect(fixed("tomorrow", Date.parse("0000-02-28T20:00:00Z")).date).toBe("0000-02-29")
  expect(fixed("today", 0, 1439).date).toBe("1970-01-01")
  expect(fixed("today", 0, -1439).date).toBe("1969-12-31")
})

test("embedded terms never rewrite a name, identifier or partial range", () => {
  const rows = source.observations.filter((row) => row.issue === "UP-029")
  expect(rows).toHaveLength(5)
  for (const { input, expected } of rows) {
    if (!input.text) throw new Error("Missing source observation")
    expect(expected.resolved === input.text).toBe(false)
    expect(fixed(input.text)).toStrictEqual({
      today: input.today,
      resolved: input.text,
      dates: [],
      date: null,
    })
  }
  const words = "nowhere aTODAY today\u0301 中today語 2now now_ @tomorrow2 𐐀now now\u200d later"
  expect(fixed(words + " (NOW).").resolved).toBe(words + " (2024-02-29).")
})

test("a period is attached only once to its own day", () => {
  const corrections = new Map([
    ["this morning", "2024-02-29 morning"],
    ["THIS AFTERNOON", "2024-02-29 afternoon"],
    ["this evening", "2024-02-29 evening"],
    ["last night", "2024-02-28 night"],
    ["yesterday morning", "2024-02-28 morning"],
    ["last Friday afternoon", "2024-02-23 afternoon"],
    ["2024-02-28 evening", "2024-02-28 evening"],
  ])
  const rows = source.observations.filter((row) => row.issue === "UP-030")
  expect(rows).toHaveLength(corrections.size)
  for (const { input, expected } of rows) {
    if (!input.text) throw new Error("Missing source observation")
    const value = fixed(input.text)
    expect(value.resolved).toBe(corrections.get(input.text))
    expect(value.resolved === expected.resolved).toBe(false)
    expect(fixed(value.resolved).resolved).toBe(value.resolved)
  }
  expect(fixed("day after tomorrow morning and tonight").resolved).toBe(
    "2024-03-02 morning and 2024-02-29 night",
  )
})

test("all ranges resolve, with the first mentioned interval selected deterministically", () => {
  for (const [first, second] of [
    ["last week", "next week"],
    ["next week", "last week"],
    ["recently", "last year"],
  ] as const) {
    const a = fixed(first)
    const b = fixed(second)
    const value = fixed(first + " and " + second)
    expect(value.resolved).toBe(a.resolved + " and " + b.resolved)
    expect(value.dates).toStrictEqual(a.dates)
    expect(value.date).toBe(a.date)
  }
  expect(fixed("last weekend then next week").dates).toStrictEqual(fixed("next week").dates)
})

test("invalid inputs and calendar overflow fail through the typed error channel", () => {
  const bad: readonly [string, number, number][] = [
    ["\ud800", anchor, 0],
    ["today", NaN, 0],
    ["today", Infinity, 0],
    ["today", anchor, -1440],
    ["today", anchor, 1440],
    ["today", anchor, 0.5],
    ["today", anchor, NaN],
    ["yesterday", Date.parse("0000-01-01T00:00:00Z"), 0],
    ["next week", Date.parse("9999-12-31T00:00:00Z"), 0],
  ]
  for (const [text, ms, offset] of bad) {
    const run = resolveTemporal(text, offset).pipe(Effect.provideService(Clock.Clock, clockAt(ms)))
    expect(Effect.runSync(Effect.flip(run))._tag).toBe("InputError")
  }
})

test("reject malformed dates and nonpositive half-lives even for future data", () => {
  for (const date of [
    "2023-02-29",
    "2024-02-00",
    "2024-1-01",
    " 2024-01-01",
    "2024-02-29\n",
    "2024-01-01T00:00:00Z",
    "２０２４-０２-２９",
  ]) {
    expect(() => temporalRecencyWeight(date, "2024-01-01", 7)).toThrow()
    expect(() => temporalRecencyWeight("2024-01-01", date, 7)).toThrow()
  }
  const bad = source.observations.filter((row) => row.issue === "UP-032")
  expect(bad.map((row) => row.expected.printedWeight)).toStrictEqual(["NaN", "2"])
  for (const half of [0, -0, -7, NaN, Infinity, -Infinity])
    for (const date of ["2024-02-22", "2024-02-29", "2024-03-01"])
      expect(() => temporalRecencyWeight(date, "2024-02-29", half)).toThrow()
})

test("keep horizontal spacing within a dated period without introducing a second date", () => {
  for (const gap of ["  ", "\t", "\u00a0", "\u3000", "\t \u2009"]) {
    expect(fixed("yesterday" + gap + "MORNING").resolved).toBe("2024-02-28" + gap + "morning")
    const explicit = "2024-01-01" + gap + "afternoon"
    expect(fixed(explicit).resolved).toBe(explicit)
    expect(fixed("last" + gap + "week").resolved).toBe("last" + gap + "week")
  }
  expect(fixed("tomorrow\nmorning").resolved).toBe("2024-03-01\n2024-02-29 morning")
})

test("case folding stays inside the pattern and does not widen the Unicode 16 word table", () => {
  for (const c of ["\ua7d2", "\ua7d4"]) {
    expect(fixed(c + "now today" + c).resolved).toBe(c + "2024-02-29 2024-02-29" + c)
  }
  expect(fixed("laſt weeK").resolved).toBe("laſt weeK")
  expect(fixed("LAST WEEK").resolved).toBe(fixed("last week").resolved)
})
