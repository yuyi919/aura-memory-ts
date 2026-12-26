import { Schema } from "effect"
import { validId } from "./belief-input.ts"
import { lifecycleProtected, readDecayRows } from "./decay.ts"
import { isAlive } from "./dynamics.ts"
import {
  ArchivalRecord,
  ArchivalWindow,
  type ArchivalPreview,
  type ArchivalRule,
  type CompletedArchivalRule,
  type DecayRecord,
} from "./generated/memory.ts"
import { compareUtf8 } from "./lexical.ts"
import { dataFields, dataList, ownField } from "./list-input.ts"
import { identityLabels, pruneRemovedEdges } from "./maintenance-lifecycle.ts"
import { hasText } from "./model.ts"
import { textOf } from "./semantic-words.ts"
import { timestampParts } from "./trust.ts"

const decode = Schema.decodeUnknownSync(
  Schema.Struct({
    ...ArchivalWindow.fields,
    records: Schema.Array(Schema.Struct({ ...ArchivalRecord.fields, row: Schema.Unknown })),
  }),
  { onExcessProperty: "error" },
)

// @aura-source src/background_brain.rs:L25-L32
// @aura-source src/background_brain.rs:L88-L162
const ageDefaults: readonly ArchivalRule[] = [
  { tag: "web-search-cache", maxAgeDays: 1, keepRecent: 0 },
  { tag: "autonomous-outcome", maxAgeDays: 7, keepRecent: 50 },
  { tag: "session-summary", maxAgeDays: 14, keepRecent: 20 },
  { tag: "proactive-session", maxAgeDays: 7, keepRecent: 20 },
  { tag: "action-plan", maxAgeDays: 14, keepRecent: 10 },
  { tag: "session-reflection", maxAgeDays: 30, keepRecent: 50 },
  { tag: "research-finding", maxAgeDays: 30, keepRecent: 100 },
  { tag: "consolidated-meta", maxAgeDays: 90, keepRecent: 200 },
  { tag: "research-project", maxAgeDays: 90, keepRecent: 50 },
  { tag: "feedback-signal", maxAgeDays: 14, keepRecent: 50 },
]
// @aura-source src/background_brain.rs:L50-L53
const completionDefaults: readonly CompletedArchivalRule[] = [
  { tag: "todo-item", maxAgeDays: 30 },
  { tag: "scheduled-task", maxAgeDays: 30 },
]

type Instant = NonNullable<ReturnType<typeof timestampParts>>
const minimum = -8_334_601_228_800
const maximum = 8_210_266_876_799

function compare(a: Instant, b: Instant) {
  return a.seconds - b.seconds || a.nanos - b.nanos
}

// @aura-source src/background_brain.rs:L1164-L1180
function recordedAt(entry: ArchivalRecord, at: Instant): Instant {
  for (const stamp of [entry.timestamp, entry.createdAtMetadata]) {
    const instant = stamp === null ? undefined : timestampParts(stamp)
    if (instant) return instant
  }
  const seconds = Math.floor(entry.createdAt)
  if (seconds < minimum || seconds > maximum) return at
  const nanos = Math.trunc(Math.min(0.999999999, Math.max(0, entry.createdAt - seconds)) * 1e9)
  return { seconds, nanos }
}

// @aura-source src/background_brain.rs:L1208-L1218
// @aura-issue UP-093 (docs/references/upstream-issues.md#up-093)
function cutoff(at: Instant, rule: CompletedArchivalRule): Instant {
  if (!hasText(rule.tag)) throw new TypeError("Invalid archival tag")
  if (!rule.maxAgeDays) return at
  const leap = at.nanos >= 1e9 ? 1 : 0
  const seconds = at.seconds + leap - rule.maxAgeDays * 86400
  if (seconds < minimum) throw new RangeError("Archival cutoff precedes the Chrono range")
  return { seconds, nanos: at.nanos - leap * 1e9 }
}

// @aura-source src/record.rs:L109-L114
export function requireSalience({ graph }: DecayRecord) {
  const salience = ownField(graph, "salience")
  if (salience === undefined || salience < 0 || salience > 1)
    throw new RangeError("Expected explicit archival salience in [0, 1]")
}

function readRecords(
  namespace: string,
  records: readonly (Omit<ArchivalRecord, "row"> & { row: unknown })[],
) {
  if (!validId(namespace)) throw new TypeError("Invalid archival scope")
  return readDecayRows(
    namespace,
    records.map((item) => item.row),
    requireSalience,
  )
    .map((row, i): ArchivalRecord => {
      const entry = records[i]
      if (!entry || !validId(row.graph.record.id)) throw new TypeError("Invalid archival record")
      for (const value of [
        entry.status,
        entry.timestamp,
        entry.createdAtMetadata,
        entry.completedAt,
      ])
        if (value !== null) textOf(value)
      return { ...entry, row }
    })
    .sort((a, b) => compareUtf8(a.row.graph.record.id, b.row.graph.record.id))
}

type Match = { id: string; time: Instant; protected: boolean; labels: ReadonlySet<string> }
type Quota = { entries: Match[]; oldestRank: number }
type Completed = { id: string; time: Instant | undefined }
const terminal = new Set(["completed", "done", "cancelled", "archived"])

// @aura-source src/background_brain.rs:L1191-L1258
function prepare(input: ArchivalWindow) {
  const fields = dataFields(input)
  fields.records = dataList(fields.records).map(dataFields)
  for (const key of ["rules", "completedRules"])
    if (Object.hasOwn(fields, key)) fields[key] = dataList(fields[key]).map(dataFields)
  if (Object.hasOwn(fields, "identityTags")) fields.identityTags = dataList(fields.identityTags)
  const config = decode(fields)
  const at = timestampParts(config.at)
  if (!at) throw new RangeError("Invalid archival clock")
  const identity = identityLabels(ownField(config, "identityTags"))
  const records = readRecords(config.namespace, config.records)
  const ages = new Map<string, Quota>()
  const tasks = new Map<string, { entries: Completed[]; until: Instant }>()
  const rules = (ownField(config, "rules") ?? ageDefaults).map((rule) => {
    const group = ages.get(rule.tag) ?? { entries: [], oldestRank: 0 }
    ages.set(rule.tag, group)
    return { group, keepRecent: rule.keepRecent, until: cutoff(at, rule) }
  })
  for (const rule of ownField(config, "completedRules") ?? completionDefaults) {
    const until = cutoff(at, rule)
    const previous = tasks.get(rule.tag)
    if (!previous || compare(previous.until, until) < 0) tasks.set(rule.tag, { entries: [], until })
  }
  for (const entry of records) {
    const { row, status, completedAt } = entry
    const { graph } = row
    const { id } = graph.record
    const tags = ownField(graph.record, "tags") ?? []
    // @aura-issue UP-088 (docs/references/upstream-issues.md#up-088)
    const guarded =
      lifecycleProtected(row) ||
      (ownField(graph, "salience") ?? 1) >= Math.fround(0.7) ||
      tags.some((tag) => identity.has(tag))
    const live = isAlive(graph.strength)
    const finished = !guarded && status !== null && terminal.has(status)
    let age: Match | undefined
    let done: Completed | undefined
    const labels = new Set(tags)
    for (const tag of labels) {
      const group = ages.get(tag)
      if (live && group) {
        age ??= { id, time: recordedAt(entry, at), protected: guarded, labels }
        group.entries.push(age)
        group.oldestRank++
      }
      const completions = tasks.get(tag)
      if (finished && completions) {
        done ??= { id, time: completedAt === null ? undefined : timestampParts(completedAt) }
        completions.entries.push(done)
      }
    }
  }
  for (const group of ages.values())
    group.entries.sort((a, b) => compare(b.time, a.time) || compareUtf8(a.id, b.id))
  return { records, ages, tasks, rules }
}

// @aura-source src/background_brain.rs:L1183-L1260
// @aura-source src/maintenance_service.rs:L574-L604
export function previewMaintenanceArchival(input: ArchivalWindow): ArchivalPreview {
  const { records, ages, tasks, rules } = prepare(input)
  const removed = new Set<string>()
  const missing = new Set<string>()
  // @aura-issue UP-142 (docs/references/upstream-issues.md#up-142)
  for (const { group, keepRecent, until } of rules) {
    while (group.oldestRank > keepRecent) {
      const entry = group.entries.at(-1)
      if (!entry || compare(entry.time, until) >= 0) break
      group.entries.pop()
      if (removed.has(entry.id)) continue
      if (entry.protected) {
        group.oldestRank--
        continue
      }
      removed.add(entry.id)
      for (const label of entry.labels) {
        const affected = ages.get(label)
        if (affected) affected.oldestRank--
      }
    }
  }
  for (const { entries, until } of tasks.values()) {
    for (const { id, time } of entries) {
      if (removed.has(id)) continue
      // @aura-issue UP-092 (docs/references/upstream-issues.md#up-092)
      if (!time) missing.add(id)
      else if (compare(time, until) < 0) removed.add(id)
    }
  }
  return {
    archived: removed.size,
    removedIds: [...removed].sort(compareUtf8),
    missingCompletionIds: [...missing].sort(compareUtf8),
    records: removed.size
      ? records
          .filter(({ row }) => !removed.has(row.graph.record.id))
          .map((entry) => ({ ...entry, row: pruneRemovedEdges(entry.row, removed) }))
      : records,
  }
}
