import { Schema } from "effect"
import { BeliefInput, BeliefInspectionInput, HypothesisInput } from "./generated/memory.ts"
import { compareUtf8, isVisible } from "./lexical.ts"
import { hasText } from "./model.ts"

const parseGroup = Schema.decodeUnknownSync(HypothesisInput, { onExcessProperty: "error" })
const parseBelief = Schema.decodeUnknownSync(BeliefInput, { onExcessProperty: "error" })

// @aura-source src/belief.rs:L238-L249
// @aura-issue UP-018 (docs/references/upstream-issues.md#up-018)
export function validId(id: string) {
  return hasText(id) && !id.includes("\0")
}

// Capture data fields before evaluating any getter on the same object.
export function captureFields(
  value: unknown,
  rules?: {
    readonly target?: { readonly namespace: string; readonly beliefId: string }
    readonly optional?: readonly string[]
    readonly lists?: readonly string[]
  },
) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new TypeError("Expected a record")

  const descriptors = Object.getOwnPropertyDescriptors(value)
  for (const key of rules?.optional ?? []) {
    if (Object.hasOwn(descriptors, key) ? !descriptors[key]?.enumerable : key in value)
      throw new TypeError("Expected own enumerable " + key)
  }
  const target = rules?.target
  const fields: Record<PropertyKey, unknown> = {}
  Object.setPrototypeOf(fields, null)
  function read(key: PropertyKey) {
    if (!Object.hasOwn(descriptors, key)) return
    const field: TypedPropertyDescriptor<unknown> | undefined = Reflect.get(descriptors, key)
    if (!field?.enumerable) return
    const item: unknown = field.get ? Reflect.apply(field.get, value, []) : field.value
    fields[key] = typeof key === "string" && rules?.lists?.includes(key) ? dataList(item) : item
  }
  if (target) {
    const keys: readonly ("namespace" | "beliefId")[] = ["namespace", "beliefId"]
    for (const key of keys) {
      read(key)
      if (fields[key] !== target[key]) throw new TypeError("Mismatched belief target")
    }
  }
  for (const key of rules?.lists ?? []) {
    if (Object.hasOwn(descriptors, key) && !descriptors[key]?.get) read(key)
  }
  for (const key of Reflect.ownKeys(descriptors)) if (!Object.hasOwn(fields, key)) read(key)
  return fields
}

function listLength(rows: readonly unknown[]): number {
  const length = rows.length
  if (!Number.isInteger(length) || length < 0 || length > 0xffff_ffff)
    throw new TypeError("Invalid array length")
  return length
}

function dataList(rows: unknown) {
  if (!Array.isArray(rows)) throw new TypeError("Expected an array")
  const length = listLength(rows)
  const result: unknown[] = []
  for (let i = 0; i < length; i++) {
    const item = Object.getOwnPropertyDescriptor(rows, i)
    if (!item || !Object.hasOwn(item, "value")) throw new TypeError("Expected list data")
    result.push(item.value)
  }
  return result
}

export function captureList<T>(rows: unknown, copy: (item: unknown) => T) {
  if (!Array.isArray(rows)) throw new TypeError("Expected an array")
  const length = listLength(rows)
  const result: T[] = []
  for (let i = 0; i < length; i++) {
    if (!Object.hasOwn(rows, i)) throw new TypeError("Missing array entry")
    result.push(copy(rows[i]))
  }
  return result
}

function captureGroup(input: unknown) {
  const copy = captureFields(input)
  copy.evidence = captureList(copy.evidence, (row) =>
    captureFields(row, { optional: ["lastActivated", "validFrom", "validUntil"] }),
  )
  return copy
}

// @aura-source src/belief.rs:L1347-L1352
// @aura-source src/belief.rs:L1379-L1405
// @aura-source src/record.rs:L286-L303
// @aura-issue UP-016 (docs/references/upstream-issues.md#up-016)
function checkedGroup(group: HypothesisInput) {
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

export function decodeHypothesis(input: HypothesisInput) {
  const group = checkedGroup(parseGroup(captureGroup(input)))
  if (!group.evidence.length) throw new TypeError("Expected a nonempty evidence array")
  return group
}

// @aura-source src/belief.rs:L238-L249
// @aura-source src/belief.rs:L456-L524
export function decodeBelief(input: BeliefInput) {
  const copy = captureFields(input)
  copy.group = captureGroup(copy.group)
  copy.contradictions = captureList(copy.contradictions, captureFields)
  copy.opposingIds = captureList(copy.opposingIds, (id) => id)
  if (copy.previous !== null) copy.previous = captureFields(copy.previous)
  const belief = parseBelief(copy)
  const group = checkedGroup(belief.group)
  const { previous } = belief
  if (
    previous &&
    (previous.namespace !== group.namespace ||
      previous.beliefId !== group.beliefId ||
      !/^(?:[a-f0-9]{12}|[1-9a-f][a-f0-9]{12,15})$/u.test(previous.winnerId))
  )
    throw new TypeError("Invalid previous winner")
  return belief
}

const parseInspection = Schema.decodeUnknownSync(BeliefInspectionInput, {
  onExcessProperty: "error",
})

// @aura-source src/epistemic_runtime.rs:L297-L339
// @aura-issue UP-022 (docs/references/upstream-issues.md#up-022)
export function decodeInspection(input: BeliefInspectionInput) {
  const copy = captureFields(input, { optional: ["limit"] })
  copy.records = captureList(copy.records, (item) => {
    const row = captureFields(item)
    row.tags = captureList(row.tags, (tag) => tag)
    return row
  })
  copy.beliefs = captureList(copy.beliefs, (item) => {
    const row = captureFields(item)
    row.recordIds = captureList(row.recordIds, (id) => id)
    return row
  })
  const inspection = parseInspection(copy)
  const { namespace } = inspection
  if (!validId(namespace)) throw new TypeError("Invalid inspection namespace")
  const recordTags = new Map<string, readonly string[]>()
  for (const record of inspection.records) {
    if (record.namespace !== namespace || !validId(record.id) || recordTags.has(record.id))
      throw new TypeError("Invalid record identity")
    if (!record.tags.every(hasText)) throw new TypeError("Invalid inspection tag")
    recordTags.set(record.id, record.tags)
  }
  const ids = new Set<string>()
  const keys = new Set<string>()
  const beliefs = inspection.beliefs
    .map((row) => {
      if (
        row.namespace !== namespace ||
        !validId(row.beliefId) ||
        ids.has(row.beliefId) ||
        !hasText(row.key) ||
        keys.has(row.key)
      )
        throw new TypeError("Invalid belief identity")
      ids.add(row.beliefId)
      keys.add(row.key)
      if (row.recordIds.some((id) => !recordTags.has(id)))
        throw new TypeError("Missing belief record")
      if (
        row.state === "empty"
          ? row.recordIds.length !== 0 || row.stability !== 0 || row.conflictMass !== 0
          : !row.recordIds.length
      )
        throw new TypeError("Inconsistent evidence for the belief state")
      const conflictMass = Math.fround(row.conflictMass)
      if (!Number.isFinite(conflictMass)) throw new TypeError("Conflict mass overflow")
      return { ...row, volatility: Math.fround(row.volatility), conflictMass }
    })
    .sort((a, b) => compareUtf8(a.beliefId, b.beliefId))
  const limit = Object.hasOwn(inspection, "limit") ? inspection.limit : undefined
  return { namespace, beliefs, recordTags, limit: Math.min(limit ?? 20, 100) }
}
