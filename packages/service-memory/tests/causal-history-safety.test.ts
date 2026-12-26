import renewalOracle from "../../../fixtures/golden/phase-4/causal-renewal.json" with { type: "json" }
import { expect, test } from "vite-plus/test"
import {
  CausalHistory,
  resolveBelief,
  type CausalWindow,
  type CausalReference,
  type CausalRemoval,
} from "../src/index.ts"

const historyScope = "work"
function visitPairs(ids: string[]): CausalWindow {
  const namespace = historyScope
  const records = ids.flatMap((id) =>
    ["c", "e"].map((prefix) => ({
      namespace,
      id: prefix + id,
      content: prefix + id,
      tags: ["same"],
      semanticType: "event",
      strength: 0.5,
      metadataOutcome: "positive",
      createdAt: prefix === "c" ? 0 : 800000,
    })),
  )
  const links = ids.map((id) => ({
    namespace,
    recordId: "e" + id,
    causedById: "c" + id,
    connectionTypes: [],
    connections: [],
  }))
  return { namespace, records, links }
}
const firstPair = visitPairs(["a"])
const emptyFrame = { namespace: historyScope, records: [], links: [] }

function startLedger() {
  const ledger = new CausalHistory(historyScope)
  const first = ledger.discover(firstPair).patterns[0]
  if (!first) throw new Error("Missing active pattern")
  const ref = { id: first.id, namespace: first.namespace, key: first.key }
  return { ledger, first, ref }
}

function historyBelief(window: CausalWindow, beliefId: string, ids: string[]) {
  const namespace = window.namespace
  const evidence = window.records
    .filter((r) => ids.includes(r.id))
    .map(({ id, createdAt }) => ({
      namespace,
      id,
      createdAt,
      confidence: 1,
      supportMass: 1,
      conflictMass: 0,
    }))
  return resolveBelief({
    group: { namespace, at: 2000000, beliefId, evidence },
    previous: null,
    contradictions: [],
    opposingIds: [],
  })
}

test("a correction requires the exact scoped key and ID, and uses the supplied time", () => {
  const { ledger, ref } = startLedger()
  expect(() => new CausalHistory(" ")).toThrow()
  expect(() => ledger.invalidate({ ...ref, namespace: "other" }, 10)).toThrow()
  expect(ledger.invalidate({ ...ref, key: ref.key + "x" }, 10)).toBe(false)
  expect(ledger.retract({ ...ref, id: "another" }, 10)).toBe(false)
  expect(ledger.invalidations()).toStrictEqual([])
  expect(ledger.invalidate(ref, 0)).toBe(true)
  expect(ledger.invalidations()[0]?.reason).toBe("manual_invalidation")
  expect(ledger.invalidations()[0]?.invalidatedAt).toBe(0)
  expect(ledger.invalidate(ref, 10.25, "纠正")).toBe(true)
  const current = ledger.invalidations()
  expect(current[0]?.reason).toBe("纠正")
  expect(current[0]?.invalidatedAt).toBe(10.25)
  for (const time of [-1, 0, 10, Infinity, NaN]) expect(() => ledger.retract(ref, time)).toThrow()
  for (const reason of ["", "  ", "a\0b", "\udfff"])
    expect(() => ledger.invalidate(ref, 11, reason)).toThrow()
  expect(ledger.invalidations()).toStrictEqual(current)
  expect(ledger.active()).toStrictEqual([])
})

test("old reports and returned references cannot rewrite the provenance of a veto", () => {
  const { ledger, first, ref } = startLedger()
  const active = ledger.active()[0]
  if (!active) throw new Error("No reference")
  Reflect.set(active, "id", "other")
  Reflect.set(first, "key", "other")
  Reflect.set(first.causeRecordIds, 0, "unrelated")
  expect(ledger.active()).toStrictEqual([ref])
  expect(ledger.invalidate(ref, 2, "change")).toBe(true)
  const marker = ledger.invalidations()[0]
  if (!marker) throw new Error("No correction")
  expect(Reflect.set(marker, "key", "other")).toBe(false)
  expect(Reflect.set(marker.causeRecordIds, 0, "unrelated")).toBe(false)
  expect(ledger.discover(firstPair).patterns).toHaveLength(0)
  expect(
    ledger.removeRecordProvenance({ namespace: historyScope, recordId: "ca", beliefIds: [] }),
  ).toStrictEqual([ref.id])
  expect(ledger.invalidations()).toHaveLength(0)
  expect(ledger.invalidate(ref, 3)).toBe(false)
})

test("foreign frames and malformed operations cannot publish partial history", () => {
  const { ledger, ref } = startLedger()
  const { namespace } = ref
  const sparse: string[] = []
  sparse.length = 1
  for (const input of [
    { namespace: "other", recordId: "ca", beliefIds: [] },
    { namespace, recordId: "ca", beliefIds: sparse },
    { namespace, recordId: "ca", beliefIds: [""] },
    { namespace, recordId: "ca", beliefIds: Object.defineProperty(["a"], 0, { get: () => "a" }) },
    Object.create({ namespace, recordId: "ca", beliefIds: [] }) as CausalRemoval,
  ])
    expect(() => ledger.removeRecordProvenance(input)).toThrow()
  expect(() => ledger.discover({ ...emptyFrame, namespace: "other" })).toThrow()
  expect(() => ledger.discover({ ...firstPair, records: [] })).toThrow()
  expect(() => ledger.retract(Object.create(ref) as CausalReference, 5)).toThrow()
  expect(ledger.active()).toStrictEqual([ref])
  expect(ledger.invalidations()).toStrictEqual([])
})

test("input accessors cannot change the history during the same operation", () => {
  const { ledger, ref } = startLedger()
  const input = {
    ...emptyFrame,
    get links() {
      ledger.retract(ref, 0)
      return []
    },
  }
  expect(() => ledger.discover(input)).toThrow()
  expect(() =>
    ledger.invalidate(
      {
        ...ref,
        get key() {
          ledger.discover(emptyFrame)
          return ref.key
        },
      },
      1,
    ),
  ).toThrow()
  expect(ledger.active()).toStrictEqual([ref])
  expect(ledger.invalidations()).toStrictEqual([])
  expect(ledger.invalidate(ref, 2)).toBe(true)
})

test("withdrawing one outcome cannot turn an equally strong competitor into advice", () => {
  const ledger = new CausalHistory(historyScope)
  const frame = visitPairs(["a", "b", "c", "d"])
  const groups = [
    historyBelief(frame, "C", ["ca", "cb", "cc", "cd"]),
    historyBelief(frame, "E", ["ea", "eb"]),
    historyBelief(frame, "F", ["ec", "ed"]),
  ]
  const start = ledger.discover(frame, groups)
  expect(start.blockedCompetition).toBe(2)
  const one = start.patterns[0]
  if (!one) throw new Error("No alternative")
  ledger.retract(one, 1)
  const after = ledger.discover(frame, groups)
  expect(after.patterns).toHaveLength(1)
  expect(after.patterns[0]?.score.evidence.competingSupport).toBe(2)
  expect(after.blockedCompetition).toBe(1)
  expect(after.rejected).toBe(1)
  expect(after.stable).toBe(0)
  expect(after.extraction.explicitCount).toBe(4)
})

function showReplacement(ledger: CausalHistory, ids: string[], offset: number) {
  const base = visitPairs(ids)
  const frame = {
    ...base,
    records: [
      ...base.records.map((r) => ({ ...r, createdAt: r.createdAt + offset, content: "ok" })),
      ...Array.from({ length: 6 }, (_, index) => ({
        namespace: historyScope,
        id: "blank" + index,
        createdAt: 1600000 + offset,
        content: "blank",
        tags: [],
        semanticType: "event",
        strength: 0.5,
      })),
    ],
  }
  const groups = ["C", "E"].map((bid) =>
    historyBelief(
      frame,
      bid,
      ids.map((s) => bid.toLowerCase() + s),
    ),
  )
  const result = ledger.discover(frame, groups)
  const marker = ledger.invalidations()[0]
  const active = result.patterns[0]
  expect(result.patterns).toHaveLength(marker ? 0 : 1)
  const ref = marker ?? active
  if (!ref) throw new Error("Missing same-key result")
  return {
    id: ref.id,
    key: ref.key,
    stable: result.stable,
    state: marker ? "Invalidated" : active?.score.assessment.state,
    reason: marker?.reason ?? null,
  }
}

for (const { name, input, expected } of renewalOracle.cases) {
  test("Rust same-key causal replacement " + name, () => {
    const ledger = new CausalHistory(historyScope)
    const initial = showReplacement(ledger, ["a", "b"], 0)
    expect(initial).toStrictEqual(expected.initial)
    expect(ledger.retract({ namespace: historyScope, ...initial }, 8)).toBe(true)
    expect(showReplacement(ledger, ["x", "y"], 1)).toStrictEqual(expected.replacement)
    const removed = ledger.removeRecordProvenance({
      namespace: historyScope,
      recordId: input.recordId,
      beliefIds: input.beliefIds,
    })
    const continued = input.resume ? showReplacement(ledger, ["x", "y"], 2) : null
    expect(continued).toStrictEqual(expected.continued)
    expect(removed).toStrictEqual(expected.removed)
    expect(ledger.invalidations().length === 1).toBe(expected.retained)
  })
}

test("retired sources can be erased without undoing a different set of current evidence", () => {
  for (const gap of [emptyFrame, visitPairs(["other"])]) {
    const ledger = new CausalHistory(historyScope)
    const initial = showReplacement(ledger, ["a", "b"], 0)
    const target = { namespace: historyScope, ...initial }
    ledger.retract(target, 8)
    showReplacement(ledger, ["x", "y"], 1)
    ledger.discover(gap)
    expect(ledger.invalidate(target, 9, "checked")).toBe(true)
    const purge = (recordId: string) =>
      ledger.removeRecordProvenance({ namespace: historyScope, recordId, beliefIds: [] })
    expect(purge("ca")).toStrictEqual([])
    expect(purge("eb")).toStrictEqual([])
    const tomb = ledger.invalidations()[0]
    expect(tomb?.causeRecordIds).toStrictEqual(["cb"])
    expect(tomb?.effectRecordIds).toStrictEqual(["ea"])
    expect(tomb?.reason).toBe("checked")
    expect(tomb?.invalidatedAt).toBe(9)
    expect(purge("cx")).toStrictEqual([initial.id])
    expect(ledger.invalidations()).toHaveLength(0)
  }
})

test("a missing unmarked target cannot be revoked from a stale selection", () => {
  const { ledger, ref } = startLedger()
  ledger.discover(emptyFrame)
  expect(ledger.retract(ref, 1)).toBe(false)
  expect(ledger.invalidations()).toHaveLength(0)
})
