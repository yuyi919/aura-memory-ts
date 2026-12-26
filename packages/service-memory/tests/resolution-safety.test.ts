import { expect, test } from "vite-plus/test"
import {
  resolveBelief,
  scoreHypothesis,
  type BeliefInput,
  type HypothesisEvidence,
} from "../src/index.ts"

const fact = (id: string, confidence: number): HypothesisEvidence => ({
  id,
  namespace: "lab",
  confidence,
  createdAt: 0,
  supportMass: 0,
  conflictMass: 0,
})
const link = (left: string, right: string) => ({ left, right })
const edge = link("a", "b")
const group = {
  namespace: "lab",
  beliefId: "policy",
  at: 0,
  evidence: [fact("a", 1), fact("b", 0.25)],
}
const contest: BeliefInput = { group, contradictions: [edge], opposingIds: [], previous: null }
const oldWinner = {
  namespace: "lab",
  beliefId: "policy",
  stability: 2,
  winnerId: scoreHypothesis({ ...group, evidence: [fact("a", 1)] }).id,
}

test("only classified edges compete, without inferring conflict from free text", () => {
  const { state, stability, winnerId } = resolveBelief({ ...contest, previous: oldWinner })
  expect({ state, stability, winnerId }).toStrictEqual({
    state: "resolved",
    stability: 3,
    winnerId: oldWinner.winnerId,
  })
  expect(resolveBelief({ ...contest, contradictions: [] }).state).toBe("singleton")
  const labelled = { ...edge, relation: "non_conflicting" }
  expect(() => resolveBelief({ ...contest, contradictions: [labelled] })).toThrow()
  expect(resolveBelief({ ...contest, contradictions: [edge, link("b", "a"), edge] })).toStrictEqual(
    resolveBelief(contest),
  )
})

test("an odd cycle, isolated evidence and independent contests each defeat a dominant winner", () => {
  const third = fact("c", 0.1)
  const fourth = fact("d", 0.3)
  for (const sample of [
    { extra: [third], links: [link("b", "c"), link("c", "a")] },
    { extra: [third], links: [] },
    { extra: [third, fourth], links: [link("c", "d")] },
  ]) {
    const evidence = [...group.evidence, ...sample.extra]
    const result = resolveBelief({
      ...contest,
      group: { ...group, evidence },
      previous: oldWinner,
      contradictions: [edge, ...sample.links],
    })
    expect(result.winnerId).toBe(null)
    expect(result.state).toBe("unresolved")
    expect(result.stability).toBe(0)
    expect(result.score).toBe(1)
    expect(result.hypotheses.flatMap((h) => h.prototypeRecordIds)).toStrictEqual(
      evidence.map((r) => r.id),
    )
  }
})

test("a connected chain puts alternating witnesses on the same side", () => {
  const evidence = [...group.evidence, fact("c", 0.95), fact("d", 0.2)]
  const links = [link("d", "c"), link("b", "c"), edge]
  const result = resolveBelief({
    ...contest,
    group: { ...group, evidence },
    contradictions: links,
    opposingIds: ["a"],
  })
  expect(result.hypotheses.map((h) => h.prototypeRecordIds)).toStrictEqual([
    ["b", "d"],
    ["a", "c"],
  ])
  expect(result.winnerId).toBe(result.hypotheses[1]?.id)
  expect(result.state).toBe("resolved")
})

test("empty evidence clears score, masses, confidence and streak even after prior wins", () => {
  expect(
    resolveBelief({
      ...contest,
      previous: oldWinner,
      group: { ...group, evidence: [] },
      contradictions: [],
    }),
  ).toStrictEqual({
    namespace: "lab",
    beliefId: "policy",
    at: 0,
    hypotheses: [],
    state: "empty",
    winnerId: null,
    score: 0,
    confidence: 0,
    supportMass: 0,
    conflictMass: 0,
    stability: 0,
  })
})

test("require scope and current visibility before any partition, including an isolate", () => {
  for (const record of [
    { ...fact("c", 1), namespace: "elsewhere" },
    { ...fact("c", 1), createdAt: 1 },
    { ...fact("c", 1), validUntil: 0 },
    { ...fact("c", 1), validFrom: 1 },
    fact("a", 1),
    fact("a\0b", 1),
  ])
    expect(() =>
      resolveBelief({ ...contest, group: { ...group, evidence: [...group.evidence, record] } }),
    ).toThrow()
  expect(() =>
    resolveBelief({
      ...contest,
      group: { ...group, evidence: [], namespace: " " },
      contradictions: [],
    }),
  ).toThrow()
})

test("self edges, unknown endpoints and ungrounded opposition fail closed", () => {
  for (const bad of [link("a", "a"), link("a", "missing"), link("b", "__proto__")])
    expect(() => resolveBelief({ ...contest, contradictions: [edge, bad] })).toThrow()
  for (const opposingIds of [["no"], ["a", "a"]])
    expect(() => resolveBelief({ ...contest, opposingIds })).toThrow()
  const hidden = { ...edge }
  const sparse = [edge]
  sparse.length = 2
  Object.setPrototypeOf(sparse, [edge, hidden])
  expect(() => resolveBelief({ ...contest, contradictions: sparse })).toThrow()
})

test("a streak is bound to its belief, namespace and prior winning ID", () => {
  for (const previous of [
    { ...oldWinner, namespace: "other" },
    { ...oldWinner, beliefId: "other" },
    { ...oldWinner, winnerId: "A" },
    { ...oldWinner, winnerId: "0000000000000" },
    { ...oldWinner, stability: 0 },
    { ...oldWinner, stability: 2 ** 24 + 1 },
    { ...oldWinner, stability: 1.1 },
  ])
    expect(() => resolveBelief({ ...contest, previous })).toThrow()
  expect(
    resolveBelief({ ...contest, previous: { ...oldWinner, stability: 2 ** 24 } }).stability,
  ).toBe(2 ** 24)
})

test("a close contest has no winner and breaks a prior streak", () => {
  const evidence = [fact("a", 0.8001), fact("b", 0.8)]
  const result = resolveBelief({ ...contest, group: { ...group, evidence }, previous: oldWinner })
  expect(result.state).toBe("unresolved")
  expect(result.winnerId).toBe(null)
  expect(result.stability).toBe(0)
})
