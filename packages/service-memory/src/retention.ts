// @aura-source src/retention.rs:L7-L14
export type RetentionPolicy = {
  readonly maxAgeDays?: number
  readonly autoDeleteBelowStrength?: number
  readonly maxRecords?: number | bigint
}

// @aura-source src/retention.rs:L16-L24
const defaults = { maxAgeDays: 0, autoDeleteBelowStrength: 0, maxRecords: 0 }

// @aura-source src/retention.rs:L26-L31
/** Check the policy switches only. This operation has no access to records or clocks. */
export function isRetentionActive(settings: RetentionPolicy = {}): boolean {
  if (Object.prototype.toString.call(settings) !== "[object Object]")
    throw new TypeError("Expected a retention options object")

  // Copy only own enumerable options. An inherited cap must not enable a policy.
  const policy = { ...defaults, ...settings }
  for (const key of Reflect.ownKeys(policy))
    if (!Object.hasOwn(defaults, key)) throw new TypeError("Unknown retention option")

  const { maxAgeDays, autoDeleteBelowStrength, maxRecords } = policy
  if (typeof maxAgeDays !== "number" || typeof autoDeleteBelowStrength !== "number")
    throw new TypeError("Expected numeric retention thresholds")
  // 64-bit usize values outside JS's safe integer range require bigint.
  if (
    typeof maxRecords === "bigint"
      ? maxRecords < 0n || maxRecords > 0xffff_ffff_ffff_ffffn
      : !Number.isSafeInteger(maxRecords) || maxRecords < 0
  )
    throw new RangeError("Expected a nonnegative safe integer or u64 bigint")

  return maxAgeDays > 0 || Math.fround(autoDeleteBelowStrength) > 0 || maxRecords > 0
}
