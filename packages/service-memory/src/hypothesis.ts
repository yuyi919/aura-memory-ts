import { Schema } from "effect"
import { beliefExp } from "./belief-exp.ts"
import {
  HypothesisInput,
  type BeliefHypothesis,
  type HypothesisEvidence,
} from "./generated/memory.ts"
import { idfLog } from "./idf-log.ts"
import { compareUtf8, isVisible } from "./lexical.ts"
import { hasText } from "./model.ts"
import { tieKey } from "./tie-key.ts"

const f32 = Math.fround
const parse = Schema.decodeUnknownSync(HypothesisInput, { onExcessProperty: "error" })

// @aura-source src/belief.rs:L238-L249
// @aura-issue UP-018 (docs/references/upstream-issues.md#up-018)
function validId(id: string) {
  return hasText(id) && !id.includes("\0")
}

// Capture data fields before evaluating any getter on the same object.
function captureFields(value: object) {
  const descriptors = Object.getOwnPropertyDescriptors(value)
  const fields: Record<PropertyKey, unknown> = {}
  Object.setPrototypeOf(fields, null)
  for (const key of Reflect.ownKeys(descriptors)) {
    const field: PropertyDescriptor | undefined = Reflect.get(descriptors, key)
    if (field?.enumerable) fields[key] = field.get ? field.get.call(value) : field.value
  }
  return fields
}

function snapshot(input: HypothesisInput) {
  const copy = captureFields(input)
  const rows = copy.evidence
  if (!Array.isArray(rows)) throw new TypeError("Expected hypothesis evidence")
  const evidence: unknown[] = []
  const length = rows.length
  if (!Number.isInteger(length) || length < 1 || length > 0xffff_ffff)
    throw new TypeError("Expected a nonempty evidence array")
  for (let i = 0; i < length; i++) {
    if (!Object.hasOwn(rows, i)) throw new TypeError("Missing evidence")
    const row: HypothesisEvidence | undefined = rows[i]
    if (!row || typeof row !== "object" || Array.isArray(row))
      throw new TypeError("Invalid evidence")
    const fields = captureFields(row)
    for (const key of ["lastActivated", "validFrom", "validUntil"]) {
      if (key in row && !Object.hasOwn(fields, key))
        throw new TypeError("Expected own evidence fields")
    }
    evidence.push(fields)
  }
  copy.evidence = evidence
  return parse(copy)
}

// @aura-source src/belief.rs:L1347-L1352
// @aura-source src/record.rs:L286-L303
// @aura-issue UP-016 (docs/references/upstream-issues.md#up-016)
function checkedGroup(input: HypothesisInput) {
  const group = snapshot(input)
  if (!hasText(group.namespace) || !validId(group.beliefId))
    throw new TypeError("Invalid belief scope")
  const seen = new Set<string>()
  for (const row of group.evidence) {
    Object.setPrototypeOf(row, null)
    if (!validId(row.id) || seen.has(row.id)) throw new TypeError("Expected unique evidence IDs")
    if (row.createdAt > group.at || !isVisible(row, group))
      throw new TypeError("Evidence outside snapshot")
    seen.add(row.id)
  }
  return group
}

// @aura-source src/belief.rs:L286-L294
function consistencyOf(rows: readonly HypothesisEvidence[], mean: number) {
  if (rows.length === 1) return 1
  let squares = 0
  for (const row of rows) {
    const delta = f32(f32(row.confidence) - mean)
    squares = f32(squares + f32(delta * delta))
  }
  const variance = f32(squares / f32(rows.length - 1))
  return f32(1 / f32(1 + variance))
}

// @aura-source src/belief.rs:L40-L44
// @aura-source src/belief.rs:L238-L329
// @aura-issue UP-017 (docs/references/upstream-issues.md#up-017)
export function scoreHypothesis(input: HypothesisInput): BeliefHypothesis {
  const { at, beliefId, evidence } = checkedGroup(input)
  const rows = evidence.toSorted((a, b) => compareUtf8(a.id, b.id))
  const prototypeRecordIds = rows.map((row) => row.id)
  const id = tieKey([beliefId, ...prototypeRecordIds].join("\0"))
    .toString(16)
    .padStart(12, "0")
  let confidenceSum = 0
  let supportMass = 0
  let conflictMass = 0
  let latest = 0
  for (const row of rows) {
    confidenceSum = f32(confidenceSum + f32(row.confidence))
    supportMass = f32(supportMass + f32(row.supportMass))
    conflictMass = f32(conflictMass + f32(row.conflictMass))
    latest = Math.max(latest, row.validFrom ?? row.createdAt)
  }
  const confidence = f32(confidenceSum / f32(rows.length))
  const consistency = consistencyOf(rows, confidence)
  const ageDays = (at - latest) / 86_400
  const recency = beliefExp(-ageDays / 14)
  const support = f32(1 + idfLog(f32(1 + supportMass)))
  const penalty = f32(f32(0.35) * idfLog(f32(1 + conflictMass)))
  const strength = f32(f32(f32(support * confidence) * recency) * consistency)
  const score = Math.max(0, f32(strength - penalty))
  return {
    id,
    beliefId,
    prototypeRecordIds,
    score,
    confidence,
    supportMass,
    conflictMass,
    recency,
    consistency,
  }
}
