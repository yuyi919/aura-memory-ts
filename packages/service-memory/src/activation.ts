// @aura-source src/record.rs:L35-L82
// @aura-source src/record.rs:L105-L109
export type Activation = {
  readonly strength: number
  readonly activationCount: number
  readonly lastActivated: number
  readonly activationVelocity: number
  readonly connections: ReadonlyMap<string, number>
  readonly feedbackNegative?: number
  readonly feedbackPositive?: number
}

const f32 = Math.fround

// @aura-source src/record.rs:L327-L356
const alpha = f32(0.3)
function activate(record: Activation, nowUnix: number) {
  // The elapsed time stays f64 until the division that produces the f32 rate.
  const gapDays = f32(Math.max(0.001, (nowUnix - record.lastActivated) / 86400))
  const rate = Math.min(100, f32(1 / gapDays))
  const previous = f32(f32(1 - alpha) * f32(record.activationVelocity))
  const strengthen = (record.feedbackNegative ?? 0) <= (record.feedbackPositive ?? 0)
  return {
    ...record,
    strength: strengthen ? Math.min(1, f32(f32(record.strength) + f32(0.2))) : record.strength,
    // Record::activate increments a u32 even when feedback suppresses strength.
    activationCount: (record.activationCount + 1) >>> 0,
    lastActivated: nowUnix,
    activationVelocity: f32(f32(alpha * rate) + previous),
    connections: new Map(record.connections),
  }
}

// @aura-source src/recall.rs:L878-L884
// @aura-source src/graph.rs:L108-L115
export function boostConnection(weight: number) {
  const current = f32(weight)
  const delta = f32(f32(0.05) * f32(1 - current))
  return Math.min(1, f32(current + delta))
}

// @aura-source src/recall.rs:L857-L899
// The caller supplies unique, visible IDs in one namespace and commits the patch after ranking.
export function activateAndStrengthen(
  records: ReadonlyMap<string, Activation>,
  rankedIds: readonly string[],
  nowUnix: number,
): ReadonlyMap<string, Activation> {
  const patch = new Map<string, ReturnType<typeof activate>>()
  for (const id of rankedIds.slice(0, 10)) {
    const record = records.get(id)
    if (!record) throw new RangeError("Missing activation record")
    const next = activate(record, nowUnix)
    // Each pair is visited once. Only the higher-ranked endpoint supplies the initial weight.
    for (const [higherId, higher] of patch) {
      const boosted = boostConnection(higher.connections.get(id) ?? 0)
      higher.connections.set(id, boosted)
      next.connections.set(higherId, boosted)
    }
    patch.set(id, next)
  }
  return patch
}
