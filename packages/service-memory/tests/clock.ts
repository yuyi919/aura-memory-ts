import { type Clock, Effect } from "effect"

export function clockAt(ms: number) {
  const nanos = BigInt(Number.isFinite(ms) ? ms : 0) * 1_000_000n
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
