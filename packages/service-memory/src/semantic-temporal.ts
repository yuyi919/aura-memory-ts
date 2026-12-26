// @aura-source src/semantic/temporal.rs:L20-L51
import { Clock, Effect } from "effect"
import { recencyDecay } from "./belief-exp.ts"
import type { TemporalResolution } from "./generated/memory.ts"
import { salienceDigit, salienceWords } from "./generated/salience-unicode.ts"
import { InputError } from "./model.ts"

const dayMillis = 86_400_000
const iso = /\d{4}-\d{2}-\d{2}/u
const digit = salienceDigit.source
const dateCandidate = new RegExp(digit + "{4}-" + digit + "{2}-" + digit + "{2}", "u")

function isoDay(day: number) {
  const date = new Date(day * dayMillis)
  if (!(date.getUTCFullYear() >= 0 && date.getUTCFullYear() <= 9999))
    throw new RangeError("Day outside four-digit calendar")
  return date.toISOString().slice(0, 10)
}

function parseDay(date: string) {
  if (typeof date !== "string" || date.length !== 10 || !iso.test(date)) return null
  const ms = Date.parse(date + "T00:00:00.000Z")
  return Number.isFinite(ms) && isoDay(ms / dayMillis) === date ? ms / dayMillis : null
}

// @aura-source src/semantic/temporal.rs:L242-L252
function extractDate(text: string) {
  const first = dateCandidate.exec(text)?.[0]
  return first && parseDay(first) !== null ? first : null
}

// @aura-source src/semantic/temporal.rs:L53-L139
const offsets = new Map<string, number>([
  ["today", 0],
  ["now", 0],
  ["yesterday", -1],
  ["tomorrow", 1],
  ["day before yesterday", -2],
  ["day after tomorrow", 2],
])
const ranges = new Map<string, readonly [number, number]>([
  ["last week", [-7, -1]],
  ["this week", [-6, 0]],
  ["next week", [1, 7]],
  ["last month", [-30, -1]],
  ["this month", [-29, 0]],
  ["last year", [-365, -1]],
  ["past week", [-7, 0]],
  ["past month", [-30, 0]],
  ["recently", [-7, 0]],
  ["lately", [-14, 0]],
])
const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"]
const parts = ["morning", "afternoon", "evening"]
// @aura-source src/semantic/temporal.rs:L270-L273
export const temporalPatternCount =
  offsets.size + ranges.size + weekdays.length * 2 + parts.length * 2 + 2

// @aura-source src/semantic/temporal.rs:L120-L164
// @aura-issue UP-029 (docs/references/upstream-issues.md#up-029)
const word = salienceWords.source.replace(/\+$/u, "")
function alternatives(values: Iterable<string>) {
  return Array.from(values, (value) =>
    value.replace(/[a-z]/gu, (letter) =>
      letter === "k" ? "[kKK]" : "[" + letter + letter.toUpperCase() + "]",
    ),
  ).join("|")
}
const weekday = "(?:" + alternatives(["last", "next"]) + ") (?:" + alternatives(weekdays) + ")"
const single = [alternatives(offsets.keys()), weekday, iso.source].join("|")
const part = alternatives(parts)
const other = [
  alternatives(ranges.keys()),
  "(?:" + alternatives(["this "]) + ")?(?:" + part + ")",
  alternatives(["tonight", "last night"]),
].join("|")
const suffix = "([\\p{Zs}\\t]+(?:" + part + "))?"
const expression = new RegExp(
  "(?<!" + word + ")(?:(" + single + ")" + suffix + "|(" + other + "))(?!" + word + ")",
  "gu",
)

// @aura-source src/semantic/temporal.rs:L166-L189
// @aura-source src/semantic/temporal.rs:L204-L220
function resolveDay(key: string, today: number) {
  if (iso.test(key)) return key
  const offset = offsets.get(key)
  if (offset !== undefined) return isoDay(today + offset)
  const target = weekdays.indexOf(key.slice(5))
  if (target < 0) throw new TypeError("Unknown temporal expression")
  const current = new Date(today * dayMillis).getUTCDay()
  const direction = key.startsWith("next ") ? 1 : -1
  const distance = (direction * (target - current) + 7) % 7 || 7
  return isoDay(today + direction * distance)
}

// @aura-source src/semantic/temporal.rs:L141-L192
// @aura-source src/semantic/temporal.rs:L222-L240
function resolveOnDay(text: string, day: number): TemporalResolution {
  const today = isoDay(day)
  const dates: string[] = []
  function replace(original: string, singleDay?: string, time?: string, rest?: string) {
    // @aura-issue UP-030 (docs/references/upstream-issues.md#up-030)
    if (singleDay) {
      const date = resolveDay(singleDay.toLowerCase(), day)
      return date + (time?.toLowerCase() ?? "")
    }
    if (!rest) return original
    const key = rest.toLowerCase()
    if (key === "last night") return isoDay(day - 1) + " night"
    if (key === "tonight") return today + " night"
    const range = ranges.get(key)
    if (!range) return today + " " + key.replace(/^this /u, "")
    const [start, end] = range
    // @aura-issue UP-031 (docs/references/upstream-issues.md#up-031)
    if (!dates.length) for (let i = start; i <= end; i++) dates.push(isoDay(day + i))
    return isoDay(day + start) + " to " + isoDay(day + end)
  }
  const resolved = text.replace(expression, replace)
  return { today, resolved, dates, date: extractDate(resolved) }
}

export function validUtcOffset(minutes: number) {
  return Number.isInteger(minutes) && Math.abs(minutes) < 1440
}

// @aura-source src/semantic/temporal.rs:L141-L145
// @aura-source src/semantic/temporal.rs:L222-L225
export function resolveTemporal(text: string, offsetMinutes = 0) {
  return Effect.flatMap(Clock.currentTimeMillis, (ms) =>
    Effect.try({
      try: () => {
        if (typeof text !== "string" || /[\ud800-\udfff]/u.test(text))
          throw new TypeError("Expected Unicode text")
        if (!Number.isFinite(ms) || !validUtcOffset(offsetMinutes))
          throw new RangeError("Invalid time or UTC offset")
        const day = Math.floor((Math.floor(ms) + offsetMinutes * 60000) / dayMillis)
        return resolveOnDay(text, day)
      },
      catch: () =>
        new InputError({
          reason: "Expected Unicode text, a four-digit date and a valid UTC offset",
        }),
    }),
  )
}

// @aura-source src/semantic/temporal.rs:L254-L268
// @aura-issue UP-032 (docs/references/upstream-issues.md#up-032)
export function temporalRecencyWeight(date: string, today: string, halfLifeDays: number) {
  const target = parseDay(date)
  const anchor = parseDay(today)
  if (target === null || anchor === null || !Number.isFinite(halfLifeDays) || halfLifeDays <= 0)
    throw new RangeError("Expected valid ISO dates and a positive finite half-life")
  return target > anchor ? 1 : recencyDecay(-(anchor - target) / halfLifeDays)
}
