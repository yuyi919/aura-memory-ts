import { Schema } from "effect"
import { BeliefInput, HypothesisInput } from "./generated/memory.ts"
import { isVisible } from "./lexical.ts"
import { hasText } from "./model.ts"

const parseGroup = Schema.decodeUnknownSync(HypothesisInput, { onExcessProperty: "error" })
const parseBelief = Schema.decodeUnknownSync(BeliefInput, { onExcessProperty: "error" })

// @aura-source src/belief.rs:L238-L249
// @aura-issue UP-018 (docs/references/upstream-issues.md#up-018)
function validId(id: string) {
  return hasText(id) && !id.includes("\0")
}

// Capture data fields before evaluating any getter on the same object.
function captureFields(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new TypeError("Expected a record")

  const descriptors = Object.getOwnPropertyDescriptors(value)
  const fields: Record<PropertyKey, unknown> = {}
  Object.setPrototypeOf(fields, null)
  for (const key of Reflect.ownKeys(descriptors)) {
    const field: PropertyDescriptor | undefined = Reflect.get(descriptors, key)
    if (field?.enumerable) fields[key] = field.get ? field.get.call(value) : field.value
  }
  return fields
}

function captureList(rows: unknown, copy: (item: unknown) => unknown) {
  if (!Array.isArray(rows)) throw new TypeError("Expected an array")
  const result: unknown[] = []
  const length = rows.length
  if (!Number.isInteger(length) || length < 0 || length > 0xffff_ffff)
    throw new TypeError("Invalid array length")
  for (let i = 0; i < length; i++) {
    if (!Object.hasOwn(rows, i)) throw new TypeError("Missing array entry")
    result.push(copy(rows[i]))
  }
  return result
}

function captureGroup(input: unknown) {
  const copy = captureFields(input)
  copy.evidence = captureList(copy.evidence, (row) => {
    if (!row || typeof row !== "object") throw new TypeError("Invalid evidence")
    const fields = captureFields(row)
    for (const key of ["lastActivated", "validFrom", "validUntil"]) {
      if (key in row && !Object.hasOwn(fields, key))
        throw new TypeError("Expected own evidence fields")
    }
    return fields
  })
  return copy
}

// @aura-source src/belief.rs:L1347-L1352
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
