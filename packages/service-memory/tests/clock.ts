import { type Clock, Effect } from "effect"

export function clockAt(ms: number) {
  const millis = Number.isFinite(ms) ? ms : 0
  const nanos =
    BigInt(Math.trunc(millis)) * 1_000_000n + BigInt(Math.trunc((millis % 1) * 1_000_000))
  return {
    currentTimeMillisUnsafe: () => ms,
    currentTimeMillis: Effect.succeed(ms),
    currentTimeNanosUnsafe: () => nanos,
    currentTimeNanos: Effect.succeed(nanos),
    monotonicTimeNanosUnsafe: () => nanos,
    monotonicTimeNanos: Effect.succeed(nanos),
    sleep: () => Effect.void,
  } satisfies Clock.Clock
}
