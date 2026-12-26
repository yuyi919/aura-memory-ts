import { expect, test } from "vite-plus/test"
import {
  detectHealthInsights,
  inspectMemoryDynamics,
  previewMemoryDecay,
  type DecayRecord,
} from "../src/index.ts"

function healthInput(id: string, strength = 0.06, level = 1): DecayRecord {
  return {
    pinned: false,
    archiveProtected: false,
    supersededAt: null,
    graph: {
      record: { namespace: "one", id, content: "private text" },
      strength,
      level,
      activationCount: 5,
      sourceType: "recorded",
      connections: [],
      connectionTypes: [],
    },
  }
}

test("all six protections keep low-strength records out of archival warnings", () => {
  const withFields = (id: string, fields: { validUntil?: number; tags?: string[] }) => {
    const row = healthInput(id)
    return { ...row, graph: { ...row.graph, record: { ...row.graph.record, ...fields } } }
  }
  const rows = [
    { ...healthInput("pinned"), pinned: true },
    healthInput("identity", 0.06, 4),
    withFields("refuted", { tags: ["consequence-support", "consequence-refute"] }),
    withFields("closed", { validUntil: 0 }),
    { ...healthInput("superseded"), supersededAt: 0 },
    { ...healthInput("host-protected"), archiveProtected: true },
    healthInput("eligible"),
    healthInput("future-risk", 0.14),
  ]
  const original = JSON.stringify(rows)
  expect(previewMemoryDecay("one", rows).archivedIds).toStrictEqual(["eligible"])
  expect(detectHealthInsights("one", rows)).toStrictEqual([
    {
      phase: "RecordHealth",
      severity: "High",
      insightType: "decay_risks",
      recordIds: ["eligible", "future-risk"],
      evidence: [{ key: "count", value: "2" }],
      description: "2 records at risk of archival (strength < 0.15)",
    },
  ])
  expect(JSON.stringify(rows)).toBe(original)
})

test("a promotion candidate can still fail the automatic durability gate", () => {
  const candidate = healthInput("tenure", 0.7, 3)
  const eligibility = inspectMemoryDynamics({
    level: 3,
    activationCount: 5,
    strength: 0.7,
    salience: 0,
    tags: [],
    connectionCount: 0,
    pinned: false,
    semanticType: "event",
    conflictMass: 0,
    volatility: 0,
  })
  expect(eligibility.canPromote).toBe(true)
  expect(eligibility.canAutoPromote).toBe(false)
  expect(eligibility.autoPromotionBlock).toBe("identity_evidence_threshold")
  expect(detectHealthInsights("one", [candidate])[0]?.recordIds).toStrictEqual(["tenure"])
  expect(candidate.graph.level).toBe(3)
})

test("health reports have a fixed detector order and copy unique record IDs in UTF-8 order", () => {
  const rows = [
    healthInput("𐀀"),
    healthInput("strong", 0.9),
    healthInput(""),
    healthInput("__proto__"),
  ]
  const result = detectHealthInsights("one", rows)
  expect(result.map((x) => x.insightType)).toStrictEqual(["decay_risks", "promotion_candidates"])
  expect(result[0]?.recordIds).toStrictEqual(["__proto__", "", "𐀀"])
  expect(detectHealthInsights("one", [...rows].reverse())).toStrictEqual(result)
  const first = result[0]
  if (!first) throw new Error("Missing insight")
  Reflect.set(first.recordIds, "length", 0)
  expect(detectHealthInsights("one", rows)[0]?.recordIds).toHaveLength(3)
  expect(JSON.stringify(result).includes("private text")).toBe(false)
})

test("no ambiguous lifecycle decision or malformed evidence becomes an insight", () => {
  const row = healthInput("entry")
  const graph = row.graph
  expect(detectHealthInsights("one", [row])).toHaveLength(1)
  const invalid = (...rows: DecayRecord[]) =>
    expect(() => detectHealthInsights("one", rows)).toThrow()
  expect(() => detectHealthInsights(" ", [])).toThrow()
  expect(() => detectHealthInsights("other", [row])).toThrow()
  invalid(row, row)
  invalid({ ...row, graph: { ...graph, record: { ...graph.record, pinned: true } } })
  const inherited = { ...graph.record }
  Object.setPrototypeOf(inherited, { validUntil: 1 })
  invalid({ ...row, graph: { ...graph, record: inherited } })
  invalid({ ...row, supersededAt: NaN })
  for (const strength of [Infinity, NaN, -1, 1.1])
    invalid({ ...row, graph: { ...graph, strength } })
  for (const activationCount of [-1, 0.5, 2 ** 32])
    invalid({ ...row, graph: { ...graph, activationCount } })
  invalid(healthInput("null\0id"))
  const missing = { ...row }
  Reflect.deleteProperty(missing, "archiveProtected")
  invalid(missing)
  const spoof = { ...row, archiveProtected: "false" }
  expect(() => Reflect.apply(detectHealthInsights, undefined, ["one", [spoof]])).toThrow()
})

test("reject accessors before reading lifecycle fields", () => {
  let reads = 0
  const original = healthInput("latest")
  const record = {
    ...original.graph.record,
    get validUntil() {
      reads++
      return 100
    },
  }
  const graph = { ...original.graph, record }
  expect(() => detectHealthInsights("one", [{ ...original, graph }])).toThrow()
  expect(reads).toBe(0)
})

test("parent fields cannot conceal scope or remove nested lifecycle protection", () => {
  const row = healthInput("x")
  const record = { ...row.graph.record, namespace: "other" }
  const sneak = {
    ...row,
    graph: { ...row.graph, record },
    get archiveProtected() {
      record.namespace = "one"
      return false
    },
  }
  expect(() => detectHealthInsights("one", [sneak])).toThrow()
  expect(record.namespace).toBe("other")
  const tags = ["consequence-refute"]
  const graph = {
    ...row.graph,
    record: { ...row.graph.record, tags },
    get strength() {
      tags.length = 0
      return 0.06
    },
  }
  expect(() => detectHealthInsights("one", [{ ...row, graph }])).toThrow()
  expect(tags).toStrictEqual(["consequence-refute"])
})

test("nested edges and array entries cannot alter another record", () => {
  const a = healthInput("a"),
    b = healthInput("b")
  const record = { ...b.graph.record, pinned: true }
  const pinned = { ...b, pinned: true, graph: { ...b.graph, record } }
  const edge = {
    id: "b",
    get weight() {
      record.pinned = false
      return 1
    },
  }
  const graph = { ...a.graph, connections: [edge] }
  expect(() => detectHealthInsights("one", [{ ...a, graph }, pinned])).toThrow()
  expect(record.pinned).toBe(true)
  const tags = ["consequence-refute"]
  Object.defineProperty(tags, 0, {
    get() {
      record.pinned = false
      return "ordinary"
    },
  })
  const tagged = { ...a, graph: { ...a.graph, record: { ...a.graph.record, tags } } }
  expect(() => detectHealthInsights("one", [tagged, pinned])).toThrow()
  expect(record.pinned).toBe(true)
})
