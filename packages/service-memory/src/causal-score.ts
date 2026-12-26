import { Schema } from "effect"
import { captureFields, validId } from "./belief-input.ts"
import { assessCausalEvidence, maxEdgesPerNamespace } from "./causal-evidence.ts"
import {
  CausalScoreInput,
  type CausalEvidence,
  type CausalEvidenceMode,
  type CausalRecord,
  type CausalScore,
} from "./generated/memory.ts"
import { compareUtf8 } from "./lexical.ts"
import { countOutcomeSignals } from "./outcome.ts"
import { log2f } from "./salience-float.ts"
import { textOf } from "./semantic-words.ts"

const decode = Schema.decodeUnknownSync(CausalScoreInput, { onExcessProperty: "error" })
const f32 = Math.fround

// @aura-source src/causal.rs:L26-L40
// @aura-source src/causal.rs:L1280-L1282
export const causalWindowSeconds = 604800
const bucket = (timestamp: number) => Math.floor(timestamp / 86400)

// @aura-source src/causal.rs:L1405-L1434
export function captureCausalRecord(value: unknown) {
  return captureFields(value, { optional: ["metadataOutcome"], lists: ["tags"] })
}

// @aura-source src/causal.rs:L1000-L1018
// @aura-source src/causal.rs:L1163-L1175
export function indexCausalRecords(namespace: string, rows: readonly CausalRecord[]) {
  if (!validId(namespace)) throw new TypeError("Invalid causal namespace")
  const records = new Map<string, CausalRecord>()
  for (const row of rows) {
    if (!validId(row.id) || row.namespace !== namespace || records.has(row.id))
      throw new TypeError("Invalid causal record identity")
    if (!Number.isSafeInteger(bucket(row.createdAt)))
      throw new RangeError("Invalid evidence bucket")
    textOf(row.content)
    textOf(row.semanticType)
    if (Object.hasOwn(row, "metadataOutcome")) textOf(row.metadataOutcome)
    for (const tag of row.tags) textOf(tag)
    records.set(row.id, row)
  }
  return records
}

// @aura-source src/causal.rs:L1405-L1421
// @aura-issue UP-043 (docs/references/upstream-issues.md#up-043)
function signature(row: CausalRecord) {
  const ascii = (text: string) => text.replace(/[A-Z]/gu, (letter) => letter.toLowerCase())
  return row.tags.length
    ? JSON.stringify(["tags", [...new Set(row.tags.map(ascii))].sort(compareUtf8)])
    : JSON.stringify(["text", row.semanticType, ascii(row.content)])
}

// @aura-source src/causal.rs:L1222-L1255
function stability(effects: readonly CausalRecord[]) {
  if (effects.length < 2) return 0.5
  let sum = 0
  for (const row of effects) sum = f32(sum + f32(row.strength))
  const mean = f32(sum / effects.length)
  if (mean === 0) return 0.5
  let squares = 0
  for (const row of effects) {
    const delta = f32(f32(row.strength) - mean)
    squares = f32(squares + f32(delta * delta))
  }
  const deviation = f32(Math.sqrt(f32(squares / effects.length)))
  return Math.max(0, f32(1 - f32(deviation / mean)))
}

// @aura-source src/causal.rs:L42-L46
// @aura-source src/causal.rs:L1257-L1277
// @aura-issue UP-040 (docs/references/upstream-issues.md#up-040)
function strength(count: number, lift: number, temporal: number, stable: number) {
  if (count < 2) return f32(lift * f32(0.3))
  const support = count >= 20 ? 1 : f32(log2f(count + 1) / log2f(21))
  let score = f32(f32(0.35) * lift)
  score = f32(score + f32(f32(0.3) * temporal))
  score = f32(score + f32(f32(0.2) * stable))
  return f32(score + f32(f32(0.15) * support))
}

type Group = Pick<CausalScoreInput, "edges" | "competingSupport" | "competingOutcomes">

// @aura-source src/causal.rs:L896-L936
// @aura-source src/causal.rs:L1000-L1066
// @aura-source src/causal.rs:L1187-L1220
// @aura-issue UP-042 (docs/references/upstream-issues.md#up-042)
function summarize(
  records: ReadonlyMap<string, CausalRecord>,
  group: Group,
  mode: CausalEvidenceMode,
) {
  const count = group.edges.length
  if (!count || count + group.competingSupport > maxEdgesPerNamespace)
    throw new RangeError("Invalid causal edge count")
  const pairs = new Map<string, Set<string>>()
  const targets = new Map<string, CausalRecord>()
  const windows = new Set<number>()
  let explicit = 0
  let forward = 0
  for (const edge of group.edges) {
    const cause = records.get(edge.causeId)
    const effect = records.get(edge.effectId)
    if (!cause || !effect) throw new TypeError("Missing causal endpoint")
    const outgoing = pairs.get(cause.id) ?? new Set<string>()
    if (outgoing.has(effect.id)) throw new TypeError("Repeated causal edge")
    outgoing.add(effect.id)
    pairs.set(cause.id, outgoing)
    targets.set(effect.id, effect)
    const gap = effect.createdAt - cause.createdAt
    if (gap > 0) forward++
    if (edge.explicit) explicit++
    else {
      if (gap <= 0 || gap > causalWindowSeconds) throw new RangeError("Invalid causal time gap")
      windows.add(bucket(effect.createdAt))
    }
  }
  for (const id of targets.keys())
    if (pairs.has(id)) throw new TypeError("Overlapping causal roles")
  const trustDirection = explicit >= 2 || (mode === "ExplicitTrusted" && explicit > 0 && count >= 2)
  const temporalConsistency = Math.max(trustDirection ? f32(0.6) : 0, f32(forward / count))
  return { explicit, windows: windows.size, temporalConsistency, causes: pairs.size, targets }
}

// @aura-source src/causal.rs:L1155-L1185
// @aura-source src/causal.rs:L1222-L1255
// @aura-issue UP-044 (docs/references/upstream-issues.md#up-044)
export function scoreCausalGroup(
  records: ReadonlyMap<string, CausalRecord>,
  group: Group,
  mode: CausalEvidenceMode,
): CausalScore {
  const { explicit, windows, temporalConsistency, causes, targets } = summarize(
    records,
    group,
    mode,
  )
  const count = group.edges.length
  const effects = [...targets.values()].sort((a, b) => compareUtf8(a.id, b.id))
  const baseRate = f32(effects.length / f32(records.size))
  const lift = f32(f32(count / causes) / baseRate)
  const normalizedLift = f32(Math.min(5, lift) / 5)
  const outcomeStability = stability(effects)
  const signals = countOutcomeSignals(
    effects.map((row) => ({
      tags: row.tags,
      semanticType: row.semanticType,
      ...(Object.hasOwn(row, "metadataOutcome")
        ? { metadataOutcome: textOf(row.metadataOutcome) }
        : {}),
    })),
  )
  const evidence: CausalEvidence = {
    explicitSupport: explicit,
    temporalSupport: count - explicit,
    temporalWindows: windows,
    competingSupport: group.competingSupport || 0,
    competingOutcomes: group.competingOutcomes || 0,
    effectSignatures: new Set(effects.map(signature)).size,
    signals,
    normalizedLift,
    strength: strength(count, normalizedLift, temporalConsistency, outcomeStability),
  }
  return {
    evidence,
    temporalConsistency,
    outcomeStability,
    assessment: assessCausalEvidence(evidence, mode),
  }
}

export function scoreCausalPattern(
  input: CausalScoreInput,
  mode: CausalEvidenceMode = "StrictRepeatedWindows",
): CausalScore {
  const fields = captureFields(input, { lists: ["edges", "records"] })
  if (!Array.isArray(fields.edges) || !Array.isArray(fields.records))
    throw new TypeError("Expected edges and records")
  if (!fields.edges.length || fields.edges.length > maxEdgesPerNamespace)
    throw new RangeError("Invalid causal edge count")
  fields.edges = fields.edges.map((value: unknown) => captureFields(value))
  fields.records = fields.records.map(captureCausalRecord)
  const group = decode(fields)
  return scoreCausalGroup(indexCausalRecords(group.namespace, group.records), group, mode)
}
