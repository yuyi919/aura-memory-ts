import { Schema } from "effect"
import { decayRows, lifecycleProtected } from "./decay.ts"
import { epistemicBlock, promotionBlock, isAlive } from "./dynamics.ts"
import { readEpistemicRows, reviewEpistemicRows } from "./epistemic.ts"
import {
  LifecycleWindow,
  type EpistemicRecord,
  type LifecyclePreview,
  type ContradictionEdge,
  type DecayRecord,
} from "./generated/memory.ts"
import { describeMemoryLevel } from "./levels.ts"
import { compareUtf8 } from "./lexical.ts"
import { dataFields, dataList, ownField } from "./list-input.ts"
import { hasText } from "./model.ts"
import { makeTaxonomy } from "./stamp.ts"

const decode = Schema.decodeUnknownSync(
  Schema.Struct({ ...LifecycleWindow.fields, records: Schema.Unknown }),
  { onExcessProperty: "error" },
)
const defaults = makeTaxonomy()

// @aura-source src/background_brain.rs:L69-L97
export function cycleValue(raw: string) {
  if (!/^(0|[1-9][0-9]{0,19})$/u.test(raw)) throw new TypeError("Expected a decimal u64 cycle")
  const value = BigInt(raw)
  if (value > 0xffff_ffff_ffff_ffffn) throw new RangeError("Cycle exceeds u64")
  return value
}

function labels(override: readonly string[] | undefined, fallback: ReadonlySet<string>) {
  if (!override) return fallback
  if (!override.every(hasText)) throw new TypeError("Invalid maintenance tag")
  return new Set(override)
}

// @aura-source src/trust.rs:L18-L41
export function identityLabels(override: readonly string[] | undefined) {
  return labels(override, defaults.identityTags)
}

// @aura-source src/maintenance_service.rs:L78-L95
// @aura-source src/trust.rs:L18-L66
function prepare(input: LifecycleWindow) {
  const fields = dataFields(input)
  for (const key of ["identityTags", "nonIdentityTags"])
    if (Object.hasOwn(fields, key)) fields[key] = dataList(fields[key])
  const config = decode(fields)
  const cycle = cycleValue(config.cycle)
  const interval = cycleValue(ownField(config, "levelFixInterval") ?? "10")
  // @aura-issue UP-090 (docs/references/upstream-issues.md#up-090)
  if (interval === 0n) throw new RangeError("Level fix interval must be positive")
  const identity = identityLabels(ownField(config, "identityTags"))
  const excluded = labels(ownField(config, "nonIdentityTags"), defaults.nonIdentityTags)
  const evidence = readEpistemicRows({ namespace: config.namespace, records: config.records })
  const permanent = new Set<string>(),
    transient = new Set<string>()
  for (const entry of evidence) {
    const { record } = entry.row.graph
    const { id } = record
    const tags = ownField(record, "tags")
    if (tags?.some((tag) => identity.has(tag))) permanent.add(id)
    else if (tags?.some((tag) => excluded.has(tag))) transient.add(id)
  }
  return {
    evidence,
    permanent,
    transient,
    fix: cycle % interval === 0n,
    decay: ownField(config, "decayEnabled") ?? true,
    reflect: ownField(config, "reflectEnabled") ?? true,
  }
}
type Window = ReturnType<typeof prepare>

// @aura-source src/background_brain.rs:L659-L725
function fixLevels({ evidence, permanent, transient, fix }: Window) {
  const stats = { totalIdentity: 0, downgraded: 0, kept: 0 }
  const rows = evidence.map(({ row }) => {
    const { graph, pinned } = row
    if (!fix || graph.level !== 4) return row
    stats.totalIdentity++
    const { id } = graph.record
    const earned = graph.activationCount >= 20 && graph.strength >= Math.fround(0.9)
    if (pinned || permanent.has(id) || (!transient.has(id) && earned)) {
      stats.kept++
      return row
    }
    stats.downgraded++
    return { ...row, graph: { ...graph, level: 3 } }
  })
  return { rows, levelFix: fix ? stats : null }
}

// @aura-source src/maintenance_service.rs:L147-L156
function refresh(
  rows: readonly DecayRecord[],
  evidence: readonly EpistemicRecord[],
  contradictions: readonly ContradictionEdge[],
) {
  const input = new Map(evidence.map((entry) => [entry.row.graph.record.id, entry]))
  const afterDecay = rows.map((row) => {
    const original = input.get(row.graph.record.id)
    if (!original) throw new Error("Missing lifecycle evidence")
    return { ...original, row }
  })
  const { report, records } = reviewEpistemicRows(afterDecay, contradictions)
  const updated = afterDecay.map(({ row, semanticType, confidence }, i) => {
    const signal = records[i]
    if (!signal || signal.id !== row.graph.record.id) throw new Error("Missing lifecycle signal")
    const { supportMass, conflictMass, volatility } = signal
    return { row, semanticType, confidence, supportMass, conflictMass, volatility }
  })
  return { updated, epistemic: report }
}

// @aura-source src/background_brain.rs:L970-L1034
// @aura-source src/record.rs:L433-L503
function reflectRows(window: Window, updated: readonly EpistemicRecord[], removed: Set<string>) {
  const report = {
    promoted: 0,
    archived: 0,
    blockedConflict: 0,
    blockedVolatility: 0,
    blockedIdentityThreshold: 0,
    blockedNonIdentity: 0,
  }
  const kept: EpistemicRecord[] = []
  for (const item of updated) {
    const { row } = item
    const { graph } = row
    const id = graph.record.id
    if (!window.reflect) {
      kept.push(item)
      continue
    }
    if (!isAlive(graph.strength) && !window.permanent.has(id) && !lifecycleProtected(row)) {
      removed.add(id)
      report.archived++
      continue
    }
    if (promotionBlock(graph) !== null) {
      kept.push(item)
      continue
    }
    const next = describeMemoryLevel(graph.level)?.next
    if (!next) throw new Error("Missing promotion target")
    const block = epistemicBlock({ ...graph, ...item }, next)
    if (block === "contradiction_record" || block === "conflicting_evidence")
      report.blockedConflict++
    else if (block === "high_volatility") report.blockedVolatility++
    else if (block === "identity_evidence_threshold") report.blockedIdentityThreshold++
    // @aura-issue UP-089 (docs/references/upstream-issues.md#up-089)
    else if (next === 4 && window.transient.has(id)) report.blockedNonIdentity++
    else if (block === null) {
      report.promoted++
      kept.push({ ...item, row: { ...row, graph: { ...graph, level: next } } })
      continue
    }
    kept.push(item)
  }
  return { kept, reflect: report }
}

// @aura-source src/maintenance_service.rs:L120-L139
// @aura-source src/background_brain.rs:L1015-L1026
// @aura-issue UP-091 (docs/references/upstream-issues.md#up-091)
export function pruneRemovedEdges(row: DecayRecord, removed: ReadonlySet<string>) {
  const { graph } = row
  const connections = graph.connections.filter((edge) => !removed.has(edge.id))
  const connectionTypes = graph.connectionTypes.filter((edge) => !removed.has(edge.id))
  return { ...row, graph: { ...graph, connections, connectionTypes } }
}

// @aura-source src/maintenance_service.rs:L78-L202
export function previewMaintenanceLifecycle(input: LifecycleWindow): LifecyclePreview {
  return currentLifecycle(input, [])
}

export function currentLifecycle(
  input: LifecycleWindow,
  contradictions: readonly ContradictionEdge[],
): LifecyclePreview {
  const window = prepare(input)
  const { rows, levelFix } = fixLevels(window)
  const { decayed, archived, archivedIds, records } = decayRows(
    rows,
    window.decay,
    window.permanent,
  )
  const { updated, epistemic } = refresh(records, window.evidence, contradictions)
  const removed = new Set(archivedIds)
  const { kept, reflect } = reflectRows(window, updated, removed)
  return {
    totalRecords: rows.length,
    levelFix,
    decay: { decayed, archived },
    epistemic,
    reflect,
    removedIds: [...removed].sort(compareUtf8),
    records: removed.size
      ? kept.map((item) => ({ ...item, row: pruneRemovedEdges(item.row, removed) }))
      : kept,
  }
}
