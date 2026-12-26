import { expect, test } from "vite-plus/test"
import versions from "../../../fixtures/golden/phase-4/belief-version.json" with { type: "json" }
import {
  BeliefRound,
  CausalHistory,
  previewConsequence,
  type BeliefRoundInput,
  type BeliefEvidenceRecord,
  type ScopedVerdict,
} from "../src/index.ts"
import { f32Hex } from "./float-fixture.ts"

const description = "The rating is positive 300 points."
function evidence(
  id: string,
  content = description,
  confidence = 0.8,
  createdAt = 20,
  sourceType = "recorded",
  validFrom = 50,
  tags = ["topic"],
): BeliefEvidenceRecord {
  return {
    createdAt,
    record: {
      confidence,
      volatility: 0,
      semanticType: "fact",
      supportMass: 0,
      conflictMass: 0,
      row: {
        pinned: false,
        supersededAt: null,
        archiveProtected: false,
        graph: {
          record: { id, namespace: "ops", content, tags, validFrom },
          level: 1,
          sourceType,
          strength: 0.9,
          activationCount: 0,
          connections: [],
          connectionTypes: [],
        },
      },
    },
  }
}
function windowOf(records: readonly BeliefEvidenceRecord[], at = 100): BeliefRoundInput {
  return { namespace: "ops", at, records, contradictions: [] }
}

for (const { name, input, expected } of [...versions.cases, ...versions.observations]) {
  test("belief version " + name, () => {
    let prior: BeliefRound | undefined
    let verdict: ScopedVerdict | undefined
    const result = []
    for (const [i, { createdAt, content, sourceType, validFrom }] of input.steps.entries()) {
      const batch = windowOf(
        ["b", "a"].map((id) => evidence(id, content, 0.8, createdAt, sourceType, validFrom)),
      )
      const next: BeliefRound = new BeliefRound(batch, prior)
      const current = next.beliefs[0],
        old = prior?.beliefs[0]
      if (!current) throw new Error("No claim")
      const { namespace, beliefId, winnerId } = current
      const retained = old?.beliefId === beliefId && old?.winnerId === winnerId
      if (!retained) {
        if (verdict) {
          const link = { namespace, beliefId: verdict.beliefId, trust: 1, consequence: "confirmed" }
          expect(() =>
            previewConsequence({ namespace, beliefId, worldVerdict: "EvidenceDebt" }, link),
          ).toThrow()
        }
        verdict = { namespace, beliefId, worldVerdict: "EvidenceDebt" }
      }
      if (!verdict) throw new Error("Missing verdict")
      if (i === 1)
        verdict = previewConsequence(verdict, {
          namespace,
          beliefId,
          trust: 1,
          consequence: "success",
        }).next
      result.push({
        retained,
        stability: f32Hex(current.stability),
        revisions: next.report.revisions,
        worldVerdict: verdict.worldVerdict,
      })
      if (i === 2 && name !== "unchanged") {
        expect(next.report.beliefsCreated).toBe(1)
        expect(next.report.beliefsPruned).toBe(1)
      }
      prior = next
    }
    expect(expected.steps).toStrictEqual([
      { retained: false, stability: "3f800000", revisions: 0, worldVerdict: "EvidenceDebt" },
      { retained: true, stability: "40000000", revisions: 0, worldVerdict: "Confirmed" },
      { retained: true, stability: "40400000", revisions: 0, worldVerdict: "Confirmed" },
      { retained: true, stability: "40800000", revisions: 0, worldVerdict: "Confirmed" },
    ])
    if (name === "unchanged") expect(result).toStrictEqual(expected.steps)
    else {
      expect(result.slice(0, 2)).toStrictEqual(expected.steps.slice(0, 2))
      expect(result.slice(2)).toStrictEqual([
        { retained: false, stability: "3f800000", revisions: 0, worldVerdict: "EvidenceDebt" },
        { retained: true, stability: "40000000", revisions: 0, worldVerdict: "EvidenceDebt" },
      ])
    }
  })
}

test("only explicit contradiction pairs take part in partitioning", () => {
  const a = evidence("a"),
    b = evidence("b")
  const graph = { ...a.record.row.graph, connectionTypes: [{ id: "b", kind: "non_conflicting" }] }
  const window = windowOf([{ ...a, record: { ...a.record, row: { ...a.record.row, graph } } }, b])
  const first = new BeliefRound(window)
  expect(first.beliefs[0]?.state).toBe("singleton")
  const contradictions = [
    { left: "a", right: "b" },
    { left: "b", right: "a" },
  ]
  const next = new BeliefRound({ ...window, contradictions }, first)
  expect(next.beliefs[0]?.state).toBe("unresolved")
  expect(next.beliefs[0]?.stability).toBe(0)
  expect(next.report.revisions).toBe(1)
  expect(next.report.churnRate).toBe(1)
  const third = new BeliefRound(window, next)
  expect(third.beliefs[0]?.stability).toBe(1)
  expect(third.report.revisions).toBe(0)
})

test("stable history is immutable, scoped, immediate and ordered", () => {
  const data = windowOf([evidence("a"), evidence("b")])
  const first = new BeliefRound(data),
    winner = first.beliefs[0]
  if (!winner) throw new Error("Missing previous winner")
  expect(Reflect.set(first, "at", 0)).toBe(false)
  expect(Reflect.set(first.beliefs, "length", 0)).toBe(false)
  expect(Reflect.set(winner, "stability", 1000)).toBe(false)
  expect(Reflect.set(winner.hypotheses[0]?.prototypeRecordIds ?? [], "length", 0)).toBe(false)
  expect(Reflect.set(first.claims[0]?.tags ?? [], "length", 0)).toBe(false)
  expect(Reflect.set(first.report, "totalBeliefs", 12)).toBe(false)
  expect(() => new BeliefRound({ ...data, at: 99 }, first)).toThrow()
  expect(() => new BeliefRound({ ...data, namespace: "other", records: [] }, first)).toThrow()
  expect(() => new BeliefRound(data, Object.create(first))).toThrow()
  const next = new BeliefRound({ ...data, records: data.records.toReversed() }, first)
  expect(next.beliefs[0]?.stability).toBe(2)
  expect(next.beliefs[0]?.beliefId).toBe(winner.beliefId)
  const gap = new BeliefRound(windowOf([]), next)
  expect(gap.report.beliefsPruned).toBe(1)
  expect(new BeliefRound(data, gap).beliefs[0]?.stability).toBe(1)
  expect(winner.stability).toBe(1)
})

test("complete scoped records and explicit endpoint pairs are required", () => {
  const a = evidence("a"),
    b = evidence("b"),
    data = windowOf([a, b])
  const wrong = {
    ...a,
    record: {
      ...a.record,
      row: {
        ...a.record.row,
        graph: {
          ...a.record.row.graph,
          record: { ...a.record.row.graph.record, namespace: "other" },
        },
      },
    },
  }
  for (const input of [
    { ...data, at: -1 },
    { ...data, at: NaN },
    windowOf([a, b, wrong]),
    windowOf([a, a]),
    windowOf([b, { ...a, createdAt: 101 }]),
    windowOf([a, { ...b, createdAt: Infinity }]),
    windowOf([a, Object.create(b)]),
    { ...data, contradictions: [{ left: "b", right: "z" }] },
    { ...data, contradictions: [{ left: "a", right: "a" }] },
    { ...data, contradictions: [{ left: "a", right: "b", kind: "supports" }] },
  ]) {
    expect(() => new BeliefRound(input)).toThrow()
  }
  let reads = 0
  const pair = {
    left: "a",
    get right() {
      reads++
      return "b"
    },
  }
  expect(() => new BeliefRound({ ...data, contradictions: [pair] })).toThrow()
  const item = {
    record: a.record,
    get createdAt() {
      reads++
      return 20
    },
  }
  expect(() => new BeliefRound(windowOf([item, b]))).toThrow()
  expect(reads).toBe(0)
})

test("only current in-group explicit edges matter and evidence can flow to causal discovery", () => {
  const a = evidence("a"),
    b = evidence("b"),
    c = evidence("c", "different content", 1, 55, "recorded", 50, ["other"])
  const d = evidence("d", description, 0.8, 0, "recorded", 101)
  const current = {
    ...windowOf([a, b, c, d]),
    contradictions: [
      { left: "b", right: "c" },
      { left: "a", right: "d" },
    ],
  }
  const first = new BeliefRound(current)
  expect(first.claims.map((g) => g.recordIds)).toStrictEqual([["a", "b"]])
  expect(first.beliefs[0]?.state).toBe("singleton")
  const records = current.records.slice(0, 3).map(
    ({
      createdAt,
      record: {
        semanticType,
        row: { graph },
      },
    }) => ({
      id: graph.record.id,
      namespace: "ops",
      createdAt,
      content: graph.record.content,
      strength: graph.strength,
      tags: graph.record.tags ?? [],
      semanticType,
    }),
  )
  const history = new CausalHistory("ops")
  const projections = history.discover(
    {
      namespace: "ops",
      records,
      links: [
        { namespace: "ops", recordId: "c", causedById: "a", connections: [], connectionTypes: [] },
      ],
    },
    first.beliefs,
  )
  expect(projections.patterns.some((p) => p.causeBeliefId === first.beliefs[0]?.beliefId)).toBe(
    true,
  )
})

test("different winning sets, identical winners and empty windows report separately", () => {
  const resolve = (x: number, y: number, prev?: BeliefRound) =>
    new BeliefRound(
      {
        ...windowOf([evidence("a", description, x), evidence("b", description, y)]),
        contradictions: [{ left: "a", right: "b" }],
      },
      prev,
    )
  const first = resolve(1, 0.2)
  const second = resolve(0.9, 0.1, first)
  const changed = resolve(0.1, 0.9, second)
  expect(second.beliefs[0]?.stability).toBe(2)
  expect(changed.beliefs[0]?.beliefId).toBe(first.beliefs[0]?.beliefId)
  expect(changed.beliefs[0]?.stability).toBe(1)
  expect(changed.report.revisions).toBe(1)
  expect(changed.report.beliefsCreated).toBe(0)
  expect(changed.report.beliefsPruned).toBe(0)
})

test("new members cannot manufacture continuity or transfer a targeted correction", () => {
  const original = windowOf([evidence("a"), evidence("b")])
  const prior = new BeliefRound(original)
  const current = new BeliefRound(windowOf([...original.records, evidence("c")]), prior)
  const first = prior.beliefs[0],
    now = current.beliefs[0]
  if (!first || !now) throw new Error("Missing hypotheses")
  expect(now.beliefId === first.beliefId).toBe(false)
  expect(now.stability).toBe(1)
  expect(current.report.beliefsCreated).toBe(1)
  expect(current.report.beliefsPruned).toBe(1)
  const old = { namespace: "ops", beliefId: first.beliefId, worldVerdict: "Refuted" as const }
  expect(() =>
    previewConsequence(old, {
      namespace: "ops",
      beliefId: now.beliefId,
      trust: 1,
      consequence: "success",
    }),
  ).toThrow()
  expect(
    previewConsequence(old, {
      namespace: "ops",
      beliefId: first.beliefId,
      trust: 1,
      consequence: "success",
    }).next,
  ).toStrictEqual(old)
})

test("an edited participant cannot transfer a verdict even if its cohort and winner IDs would be identical", () => {
  const base = windowOf([evidence("a"), evidence("b")])
  const previous = new BeliefRound(base)
  const next = new BeliefRound(
    windowOf([evidence("a"), evidence("b", "The rating is negative 300 points.")]),
    previous,
  )
  expect(next.claims).toStrictEqual(previous.claims)
  expect(next.beliefs[0]?.beliefId === previous.beliefs[0]?.beliefId).toBe(false)
  expect(next.beliefs[0]?.stability).toBe(1)
  expect(next.beliefs[0]?.winnerId === previous.beliefs[0]?.winnerId).toBe(false)
})

test("closing or reopening a validity window changes identity even before the endpoint", () => {
  const a = evidence("a"),
    b = evidence("b"),
    graph = a.record.row.graph
  const bounded = {
    ...a,
    record: {
      ...a.record,
      row: { ...a.record.row, graph: { ...graph, record: { ...graph.record, validUntil: 101 } } },
    },
  }
  const base = windowOf([a, b]),
    shorter = windowOf([bounded, b])
  const original = new BeliefRound(base)
  const closed = new BeliefRound(shorter, original)
  const reopened = new BeliefRound(base, closed)
  expect(closed.beliefs[0]?.beliefId === original.beliefs[0]?.beliefId).toBe(false)
  expect(reopened.beliefs[0]?.beliefId).toBe(original.beliefs[0]?.beliefId)
  expect(reopened.beliefs[0]?.stability).toBe(1)
  expect(new BeliefRound({ ...shorter, at: 101 }, closed).beliefs).toHaveLength(0)
})
