import { Schema } from "effect"
import { captureFields, validId } from "./belief-input.ts"
import { ConceptInput, type ConceptBelief, type MemoryRecord } from "./generated/memory.ts"
import { routeStateOf } from "./dynamics.ts"
import { compareUtf8, isVisible } from "./lexical.ts"
import { captureList } from "./list-input.ts"
import { hasText } from "./model.ts"

const parse = Schema.decodeUnknownSync(ConceptInput, { onExcessProperty: "error" })

// @aura-source src/record.rs:L286-L325
// @aura-issue UP-016 (docs/references/upstream-issues.md#up-016)
function snapshot(input: ConceptInput) {
  const copy = captureFields(input)
  copy.records = captureList(copy.records, (item) =>
    captureFields(item, {
      optional: ["tags", "validFrom", "validUntil", "pinned"],
      lists: ["tags"],
    }),
  )
  copy.beliefs = captureList(copy.beliefs, (item) =>
    captureFields(item, { lists: ["recordIds", "tags"] }),
  )
  return parse(copy)
}

// @aura-source src/belief.rs:L635-L648
// @aura-source src/belief.rs:L1379-L1405
// @aura-source src/concept.rs:L780-L799
// @aura-source src/concept.rs:L1374-L1386
// @aura-issue UP-022 (docs/references/upstream-issues.md#up-022)
function validate(row: ConceptBelief, records: ReadonlyMap<string, MemoryRecord>) {
  const [semanticType] = row.semanticType.split("#", 1)
  if (!semanticType || !validId(semanticType) || !/^[^:#]+(?:#[0-9]+)?$/u.test(row.semanticType))
    throw new TypeError("Expected a semantic type with an optional subcluster number")
  if (!row.tags.length || row.tags.some((tag) => !validId(tag) || /[:,]/u.test(tag)))
    throw new TypeError("Expected unambiguous belief tags")
  if ((row.state === "empty") !== (row.recordIds.length === 0))
    throw new TypeError("Inconsistent belief evidence")
  if (row.recordIds.some((id) => !records.has(id))) throw new TypeError("Missing concept record")
  const supportMass = Math.fround(row.supportMass)
  if (!Number.isFinite(supportMass)) throw new RangeError("Invalid concept support")
  return {
    ...row,
    semanticType,
    tags: [...new Set(row.tags)].sort(compareUtf8),
    recordIds: [...new Set(row.recordIds)].sort(compareUtf8),
    supportMass,
    confidence: Math.fround(row.confidence),
  }
}

// @aura-source src/concept.rs:L22-L25
// @aura-source src/concept.rs:L737-L776
// @aura-issue UP-026 (docs/references/upstream-issues.md#up-026)
function eligible(b: ConceptBelief) {
  return (
    b.worldVerdict !== "Refuted" &&
    (b.state === "singleton" || b.state === "resolved") &&
    b.stability >= 2 &&
    b.confidence >= Math.fround(0.55)
  )
}

// @aura-source src/concept.rs:L55-L58
// @aura-source src/concept.rs:L460-L499
export function prepareConcepts(input: ConceptInput) {
  const data = snapshot(input)
  if (!validId(data.namespace)) throw new TypeError("Invalid concept namespace")
  const records = new Map<string, MemoryRecord>()
  for (const row of data.records) {
    if (!isVisible(row, data) || !validId(row.id) || records.has(row.id))
      throw new TypeError("Invalid record scope, time or identity")
    if (!hasText(row.content) || (row.tags && !row.tags.every(hasText)))
      throw new TypeError("Invalid concept record text")
    records.set(row.id, row)
  }
  const ids = new Set<string>()
  const partitions = new Map<string, ConceptBelief[]>()
  let seedsFound = 0
  let seedsCapped = 0
  for (const row of data.beliefs) {
    if (row.namespace !== data.namespace || !validId(row.beliefId) || ids.has(row.beliefId))
      throw new TypeError("Invalid concept belief identity")
    ids.add(row.beliefId)
    const belief = validate(row, records)
    if (!eligible(belief)) continue
    // @aura-issue UP-108 (docs/references/upstream-issues.md#up-108)
    if (belief.recordIds.some((id) => routeStateOf(records.get(id)?.tags ?? []) === "Refuted"))
      continue
    seedsFound++
    const part = partitions.get(belief.semanticType) ?? []
    part.push(belief)
    partitions.set(belief.semanticType, part)
  }
  const byId = (a: ConceptBelief, b: ConceptBelief) => compareUtf8(a.beliefId, b.beliefId)
  for (const part of partitions.values()) {
    if (part.length > 80) {
      seedsCapped += part.length - 80
      part.sort((a, b) => b.stability - a.stability || byId(a, b))
      part.length = 80
    } else part.sort(byId)
  }
  return { records, partitions, seedsFound, seedsCapped }
}
