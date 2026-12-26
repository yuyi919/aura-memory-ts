import { expect, test } from "vite-plus/test"
import {
  previewMemoryDecay,
  resolveBelief,
  scoreHypothesis,
  type DecayRecord,
  type HypothesisEvidence,
} from "../src/index.ts"

const scope = { namespace: "lab", beliefId: "policy" }

function fact(id: string, confidence: number): HypothesisEvidence {
  return {
    namespace: scope.namespace,
    id,
    confidence,
    supportMass: 0,
    conflictMass: 0,
    createdAt: 0,
  }
}

test("closing a long odd cycle invalidates even a stable winner and keeps every witness", () => {
  const size = 513
  const evidence = Array.from({ length: size }, (_, i) => fact(String(i), i % 2 ? 0.1 : 1))
  const group = { ...scope, at: 0, evidence }
  const edges = evidence.slice(1).map(({ id }, i) => ({ left: String(i), right: id }))
  const open = resolveBelief({ group, contradictions: edges, opposingIds: [], previous: null })
  expect(open.state).toBe("resolved")
  if (!open.winnerId) throw new Error("Expected the stronger side to win")
  const cycle = [...edges, { left: String(size - 1), right: "0" }]
  const closed = resolveBelief({
    group,
    contradictions: [...cycle, ...cycle.map(({ left, right }) => ({ left: right, right: left }))],
    opposingIds: [],
    previous: { ...scope, winnerId: open.winnerId, stability: 100 },
  })
  expect(closed.state).toBe("unresolved")
  expect(closed.winnerId).toBe(null)
  expect(closed.stability).toBe(0)
  expect(closed.hypotheses.length).toBe(size)
  expect(closed.hypotheses.map((row) => row.prototypeRecordIds)).toStrictEqual(
    evidence
      .map(({ id }) => id)
      .sort()
      .map((id) => [id]),
  )
})

test("repeatedly activating a stale rule cannot improve its side of a contest", () => {
  const at = 28 * 86_400
  const old = { ...fact("a", 1), createdAt: at, validFrom: 0 }
  const recent = { ...fact("b", 0.75), createdAt: at }
  const evaluate = (left: HypothesisEvidence) =>
    resolveBelief({
      group: { ...scope, at, evidence: [left, recent] },
      contradictions: [{ left: left.id, right: recent.id }],
      opposingIds: [],
      previous: null,
    })
  const initial = evaluate(old)
  expect(initial.winnerId).toBe(scoreHypothesis({ ...scope, at, evidence: [recent] }).id)
  for (let day = 0; day <= 28; day++) {
    expect(evaluate({ ...old, lastActivated: day * 86_400 })).toStrictEqual(initial)
  }
  const revised = { ...old, validFrom: at }
  expect(evaluate(revised).winnerId).toBe(scoreHypothesis({ ...scope, at, evidence: [revised] }).id)
})

test("decay never reduces or archives a refuted route, even below the live threshold", () => {
  function row(id: string, strength: number, tags: string[]): DecayRecord {
    return {
      graph: {
        record: { namespace: scope.namespace, id, content: "evidence", tags, pinned: false },
        strength,
        level: 1,
        sourceType: "recorded",
        activationCount: 0,
        connections: [],
        connectionTypes: [],
      },
      pinned: false,
      archiveProtected: false,
      supersededAt: null,
    }
  }
  const keep = [
    row("zero", 0, ["consequence-refute"]),
    row("low", Math.fround(0.01), [
      "consequence-inconclusive",
      "consequence-support",
      "consequence-refute",
    ]),
    row("strong", 0.75, ["consequence-refute", "consequence-support"]),
  ]
  let records: readonly DecayRecord[] = [...keep, row("ordinary", 0.01, ["consequence-support"])]
  for (let i = 0; i < 100; i++) {
    const report = previewMemoryDecay(scope.namespace, records, i % 3 !== 1)
    expect(report.archivedIds).toStrictEqual(i === 0 ? ["ordinary"] : [])
    expect(report.records).toStrictEqual(keep)
    records = report.records
  }
})
