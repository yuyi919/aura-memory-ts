// @aura-source src/trust.rs:L119-L163
// @aura-source src/trust.rs:L299-L346
export type TrustEvidence = {
  readonly source?: string
  readonly sourceType?: string
  readonly trustScore?: number
  readonly timestamp?: string
  readonly createdAt?: string
}

export type TrustSettings = {
  readonly sourceAuthority?: ReadonlyMap<string, number>
  readonly recencyBoostMax?: number
  readonly recencyHalfLifeDays?: number
}

const f32 = Math.fround

// @aura-source src/trust.rs:L151-L163
export const trustDefaults = Object.freeze({
  recencyBoostMax: f32(0.2),
  recencyHalfLifeDays: 7,
  fusionMode: "family",
})

// @aura-source src/trust.rs:L316-L324
// chrono 0.4.45 accepts a space, lowercase t/z and U+2212 in a numeric offset.
// timestamp() discards subseconds, including the extra second stored at :59.
const rfc3339 =
  /^(\d{4})-(\d{2})-(\d{2})[Tt ](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(?:[Zz]|([+\u2212-])(\d{2}):(\d{2}))$/u

export function timestampParts(input: string) {
  const match = rfc3339.exec(input)
  if (!match) return
  const [
    ,
    year,
    month,
    day,
    hour,
    minute,
    second,
    fraction = "",
    sign,
    zoneHour = "0",
    zoneMinute = "0",
  ] = match
  if (
    Number(hour) > 23 ||
    Number(minute) > 59 ||
    Number(second) > 60 ||
    Number(zoneHour) > 23 ||
    Number(zoneMinute) > 59
  )
    return

  // setUTCFullYear preserves years 0000–0099. Reject any month or day rollover.
  const date = new Date(0)
  const monthIndex = Number(month) - 1
  const midnight = date.setUTCFullYear(Number(year), monthIndex, Number(day))
  if (date.getUTCMonth() !== monthIndex || date.getUTCDate() !== Number(day)) return
  const offset = (sign === "+" ? 1 : -1) * (Number(zoneHour) * 60 + Number(zoneMinute))
  const seconds =
    midnight / 1000 +
    (Number(hour) * 60 + Number(minute) - offset) * 60 +
    Math.min(Number(second), 59)
  // chrono represents a leap second as second :59 plus at least 1e9 nanoseconds.
  const nanos = Number(fraction.slice(0, 9).padEnd(9, "0")) + (second === "60" ? 1e9 : 0)
  return { seconds, nanos }
}

export function parseTimestamp(input: string): number | undefined {
  return timestampParts(input)?.seconds
}

// @aura-source src/trust.rs:L277-L289
export function isFutureTimestamp(input: string, millis: number) {
  const at = timestampParts(input)
  if (!at) return false
  const seconds = Math.floor(millis / 1000)
  return at.seconds === seconds ? at.nanos > (millis - seconds * 1000) * 1e6 : at.seconds > seconds
}

function weight(value: number) {
  if (!Number.isFinite(value) || value < 0 || !Number.isFinite(f32(value))) {
    throw new RangeError("invalid trust weight")
  }
  return f32(value)
}

// @aura-source src/trust.rs:L142-L158
export function authoritySnapshot(overrides?: ReadonlyMap<string, number>) {
  const authority = new Map([
    ["user-telegram", f32(1.2)],
    ["user-desktop", f32(1.2)],
    ["user-voice", f32(1.2)],
    ["user-confirmed", f32(1.2)],
    ["agent-interactive", 1],
    ["system", f32(0.9)],
    ["agent", f32(0.85)],
    ["agent-autonomous", f32(0.75)],
    ["agent-worker", f32(0.7)],
    ["agent-inference", f32(0.65)],
  ])
  if (overrides !== undefined) {
    if (typeof overrides?.get !== "function" || typeof overrides[Symbol.iterator] !== "function") {
      throw new RangeError("invalid source authority map")
    }
    for (const [source, value] of overrides) {
      if (typeof source !== "string" || /[\ud800-\udfff]/u.test(source)) {
        throw new RangeError("invalid source authority key")
      }
      authority.set(source, weight(value))
    }
  }
  return authority
}

// @aura-source src/record.rs:L143-L143
// @aura-source src/trust.rs:L334-L341
function sourceFactor(sourceType = "recorded") {
  switch (sourceType) {
    case "recorded":
      return 1
    case "inferred":
      return f32(0.85)
    case "generated":
      return f32(0.8)
    default:
      return f32(0.9)
  }
}

// @aura-source src/trust.rs:L299-L346
export function makeTrustScorer(settings: TrustSettings = {}) {
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
    throw new RangeError("invalid trust settings")
  }
  const {
    sourceAuthority,
    recencyBoostMax = trustDefaults.recencyBoostMax,
    recencyHalfLifeDays = trustDefaults.recencyHalfLifeDays,
  } = settings
  const authority = authoritySnapshot(sourceAuthority)
  const maxBoost = weight(recencyBoostMax)
  const halfLife = weight(recencyHalfLifeDays)
  if (halfLife === 0) throw new RangeError("invalid recency half-life")

  return (evidence: TrustEvidence, nowUnix: number): number => {
    const timestamp =
      parseTimestamp(evidence.timestamp ?? evidence.createdAt ?? "") ?? nowUnix - 14 * 86400
    // Age uses f64 through the whole-hour boundary. The boost decreases
    // linearly to zero at the configured half-life.
    const hours = Math.floor(Math.max(0, (nowUnix - timestamp) / 3600))
    const elapsed = f32(f32(hours / 24) / halfLife)
    const boost = f32(maxBoost * Math.max(0, f32(1 - elapsed)))
    const base = f32(f32(evidence.trustScore ?? 0.5) + boost)
    const weighted = f32(base * (authority.get(evidence.source ?? "") ?? f32(0.85)))
    return Math.min(1, Math.max(f32(0.05), f32(weighted * sourceFactor(evidence.sourceType))))
  }
}
