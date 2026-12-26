// @aura-source src/trust.rs:L305-L308
const decimal = /^[+-]?(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/

// Every f32 midpoint is a multiple of 2^-150. Express it exactly in units
// of 10^-150. Only the bounded binary value ever enters BigInt arithmetic.
function compareMidpoint(match: RegExpExecArray, value: number) {
  const [, whole = "", fraction = "", exponent = "0"] = match
  const digits = (whole + fraction).replace(/^0+/, "")
  const boundary = (BigInt(value * 2 ** 150) * 5n ** 150n).toString()
  const point = digits.length - fraction.length + Number(exponent)
  const order = point - (boundary.length - 150)
  if (order !== 0) return order
  for (let i = 0; i < Math.max(digits.length, boundary.length); i++) {
    const difference = Number(digits[i] ?? 0) - Number(boundary[i] ?? 0)
    if (difference !== 0) return difference
  }
  return 0
}

export function parseTrustScore(input: string | undefined): number {
  if (input === undefined) return 0.5
  const match = decimal.exec(input)
  if (!match || (!match[1] && !match[2])) {
    if (/^[+-]?nan$/i.test(input)) return NaN
    if (/^[+-]?inf(?:inity)?$/i.test(input)) return input.startsWith("-") ? -Infinity : Infinity
    return 0.5
  }

  const value = Number(input)
  const rounded = Math.fround(value)
  const magnitude = Math.abs(value)
  if (rounded === value || magnitude >= 2 ** 128) return rounded

  // Double rounding can only change the result at an exact f32 midpoint.
  // Reflect the nearest endpoint across the f64 value to detect the other
  // f32 endpoint. At overflow the upper endpoint represents 2^128.
  const nearest = Math.min(Math.abs(rounded), 2 ** 128)
  const other = 2 * magnitude - nearest
  if (other !== Math.fround(other)) return rounded
  const side = compareMidpoint(match, magnitude)
  if (side === 0) return rounded
  const chosen = side < 0 ? Math.min(nearest, other) : Math.max(nearest, other)
  return Math.sign(value) * Math.fround(chosen)
}

// @aura-source src/trust.rs:L261-L265
// @aura-source src/maintenance_service.rs:L848-L861
// For finite nonnegative f32, multiplication by 100 is exact in f64.
// Rust rounds half cents to even and preserves -0.
export function formatTrustScore(score: number): string {
  const value = Math.fround(score)
  if (Object.is(value, -0)) return "-0.00"
  if (value >= 2 ** 23) return BigInt(value).toString() + ".00"
  const scaled = value * 100
  const cents = scaled % 2 === 0.5 ? Math.floor(scaled) : Math.round(scaled)
  return (cents / 100).toFixed(2)
}
