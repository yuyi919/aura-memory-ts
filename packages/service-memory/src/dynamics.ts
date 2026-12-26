// @aura-source src/record.rs:L14-L51
// @aura-source src/record.rs:L93-L139
import type {
  MemoryDynamics,
  MemoryDynamicsInput,
  MemoryLevel,
  PromotionBlock,
  RouteStateClass,
} from "./generated/memory.ts"
import { describeMemoryLevel } from "./levels.ts"

const f32 = Math.fround

// @aura-source src/record.rs:L265-L280
// The salience term is additional. A fully connected, active identity can exceed 1.
export function importance(
  row: Pick<
    MemoryDynamicsInput,
    "level" | "strength" | "connectionCount" | "activationCount" | "salience"
  >,
) {
  const salience = Math.min(1, Math.max(0, f32(row.salience)))
  const level = row.level / 4
  const connections = Math.min(1, f32(f32(row.connectionCount) / 50))
  const activations = Math.min(1, f32(f32(row.activationCount) / 20))
  let score = f32(f32(0.4) * row.strength)
  score = f32(score + f32(0.25 * level))
  score = f32(score + f32(f32(0.2) * connections))
  score = f32(score + f32(f32(0.15) * activations))
  return f32(score + f32(f32(0.1) * salience))
}

// @aura-source src/record.rs:L358-L376
function legacyStrength(row: MemoryDynamicsInput, level: MemoryLevel) {
  if (row.pinned) return row.strength
  const base = level.decayRate
  const ceiling = f32(0.999)
  const frequency = Math.min(1, f32(f32(row.activationCount) / 10))
  const rate = f32(base + f32(f32(ceiling - base) * frequency))
  const bias = f32(f32(0.03) * row.salience)
  const effective = Math.min(ceiling, f32(Math.min(ceiling, rate) + bias))
  return f32(row.strength * effective)
}

// @aura-source src/consequence.rs:L22-L25
// @aura-source src/record.rs:L382-L406
export function routeStateOf(tags: readonly string[]): RouteStateClass {
  if (tags.includes("consequence-refute")) return "Refuted"
  if (tags.includes("consequence-support")) return "Confirmed"
  if (tags.includes("consequence-inconclusive")) return "EvidenceDebt"
  return "Candidate"
}

// @aura-source src/record.rs:L408-L431
const retention = {
  Candidate: f32(0.8),
  EvidenceDebt: f32(0.9),
  Confirmed: f32(0.98),
  Refuted: 1,
} satisfies Record<RouteStateClass, number>

export function routeStrength(
  row: Pick<MemoryDynamicsInput, "level" | "pinned" | "strength">,
  state: RouteStateClass,
) {
  return row.pinned || row.level === 4 ? row.strength : f32(row.strength * retention[state])
}

// @aura-source src/record.rs:L161-L194
// @aura-source src/record.rs:L461-L488
export function epistemicBlock(
  row: Pick<
    MemoryDynamicsInput,
    "activationCount" | "strength" | "semanticType" | "volatility" | "conflictMass"
  >,
  target: number | null,
): PromotionBlock | null {
  if (target === null) return "already_identity"
  if (target >= 3) {
    if (row.semanticType === "contradiction") return "contradiction_record"
    if (row.conflictMass > 0) return "conflicting_evidence"
    if (row.volatility >= f32(0.2)) return "high_volatility"
  }
  if (target === 4 && (row.activationCount < 20 || row.strength < f32(0.9))) {
    return "identity_evidence_threshold"
  }
  return null
}

// @aura-source src/record.rs:L433-L459
export function promotionBlock(
  row: Pick<MemoryDynamicsInput, "level" | "activationCount" | "strength">,
): PromotionBlock | null {
  if (row.level === 4) return "already_identity"
  if (row.activationCount < 5) return "insufficient_activation"
  if (row.strength < f32(0.7)) return "insufficient_strength"
  return null
}

// @aura-source src/record.rs:L377-L380
export const isAlive = (strength: number) => strength >= f32(0.05)

// @aura-source src/record.rs:L490-L503
// Both decay methods take a copy of the current record. Neither updates promotion inputs.
export function projectDynamics(input: MemoryDynamicsInput): MemoryDynamics {
  const level = describeMemoryLevel(input.level)
  if (!level) throw new RangeError("invalid memory level")
  const row = {
    ...input,
    strength: f32(input.strength),
    volatility: f32(input.volatility),
    salience: Math.min(1, Math.max(0, f32(input.salience))),
  }
  const routeState = routeStateOf(row.tags)
  const basic = promotionBlock(row)
  const policy = epistemicBlock(row, level.next)
  const block = basic ?? policy
  return {
    level,
    routeState,
    importance: importance(row),
    alive: isAlive(row.strength),
    canPromote: basic === null,
    epistemicBlock: policy,
    autoPromotionBlock: block,
    canAutoPromote: block === null,
    legacyStrength: legacyStrength(row, level),
    routeStrength: routeStrength(row, routeState),
  }
}
