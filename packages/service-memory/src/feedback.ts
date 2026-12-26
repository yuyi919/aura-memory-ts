// @aura-source src/aura.rs:L11081-L11153
import type { Activation } from "./activation.ts"
import type { MemoryFeedback } from "./generated/memory.ts"

const f32 = Math.fround
type Row = Pick<Activation, "strength" | "feedbackNegative" | "feedbackPositive"> & {
  readonly feedbackLast?: string
}

// @aura-source src/aura.rs:L11100-L11105
// Exact halfway cases for binary seconds at three decimal places are odd
// sixteenths. Rust rounds ties to even, while toFixed rounds them up.
function feedbackTimestamp(seconds: number) {
  if (Number.isInteger(seconds * 16) && (seconds * 1000) % 2 === 0.5)
    return (Math.floor(seconds * 1000) / 1000).toFixed(3)
  return seconds.toFixed(3)
}

// @aura-source src/aura.rs:L11106-L11127
// Counters are private integers, never arbitrary metadata strings. Preserve
// the u32 increment and signed i32 difference of the Rust release build.
export function feedbackPatch(row: Row, useful: boolean, seconds: number) {
  const { feedbackPositive = 0, feedbackNegative = 0, strength } = row
  return {
    feedbackPositive: useful ? (feedbackPositive + 1) >>> 0 : feedbackPositive,
    feedbackNegative: useful ? feedbackNegative : (feedbackNegative + 1) >>> 0,
    feedbackLast: feedbackTimestamp(seconds),
    strength: useful
      ? Math.min(1, f32(f32(strength) + f32(0.1)))
      : Math.max(0, f32(f32(strength) - f32(0.15))),
  }
}

// @aura-source src/aura.rs:L11135-L11153
export function feedbackSnapshot(row: Row): MemoryFeedback {
  const { feedbackPositive: positive = 0, feedbackNegative: negative = 0 } = row
  return { positive, negative, net: (positive - negative) | 0, last: row.feedbackLast ?? null }
}
