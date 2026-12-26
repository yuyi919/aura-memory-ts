// @aura-source src/levels.rs:L14-L120
import type { MemoryLevel } from "./generated/memory.ts"

function level(value: number, name: string, decayRate: number): MemoryLevel {
  const core = value >= 3
  return Object.freeze({
    value,
    name,
    decayRate: Math.fround(decayRate),
    dna: core ? "user_core" : "general",
    identitySdr: core,
    next: value < 4 ? value + 1 : null,
    tier: core ? "core" : "cognitive",
    cognitive: !core,
    core,
  })
}

const levels = [
  level(1, "WORKING", 0.8),
  level(2, "DECISIONS", 0.9),
  level(3, "DOMAIN", 0.95),
  level(4, "IDENTITY", 0.99),
]

/** Level::default is Working. The numeric projection is absent for unknown levels. */
export function describeMemoryLevel(value = 1): MemoryLevel | null {
  return Number.isInteger(value) && value >= 1 && value <= 4 ? (levels[value - 1] ?? null) : null
}
