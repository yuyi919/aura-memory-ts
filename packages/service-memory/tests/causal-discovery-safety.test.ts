import { expect, test } from "vite-plus/test"
import {
  discoverCausalPatterns,
  resolveBelief,
  nodeIdFor,
  Topology,
  type BeliefResolution,
  type CausalRecord,
  type CausalWindow,
} from "../src/index.ts"

const point = (id: string, createdAt = 0): CausalRecord => ({
  namespace: "lab",
  id,
  createdAt,
  content: id,
  tags: ["hit"],
  strength: 0.5,
  semanticType: "event",
  metadataOutcome: "positive",
})

const sampleWindow: CausalWindow = {
  namespace: "lab",
  records: [point("c"), point("left", 1), point("right", 1)],
  links: [],
}
function together(
  ids: string[],
  beliefId = "effect",
  opposingIds: string[] = [],
): BeliefResolution {
  return resolveBelief({
    group: {
      namespace: "lab",
      at: 1000,
      beliefId,
      evidence: ids.map((id) => ({
        namespace: "lab",
        id,
        createdAt: 1,
        confidence: opposingIds.includes(id) ? 0.1 : 1,
        supportMass: 1,
        conflictMass: 0,
      })),
    },
    previous: null,
    contradictions: [],
    opposingIds,
  })
}
const targets = together(["left", "right"])

test("changing the evidence rule alone recalculates the gates", () => {
  const original = discoverCausalPatterns(sampleWindow, [targets])
  expect(original.mode).toBe("StrictRepeatedWindows")
  expect(original.stable).toBe(0)
  expect(original.blockedEvidence).toBe(1)
  const recovery = discoverCausalPatterns(sampleWindow, [targets], "TemporalClusterRecovery")
  expect(recovery.stable).toBe(1)
  expect(recovery.patterns[0]?.score.assessment.kind).toBe("causes")
  expect(discoverCausalPatterns(sampleWindow, [targets])).toStrictEqual(original)
})

test("a scoped topology may supply weights but cannot manufacture evidence", () => {
  const graph = new Topology()
  graph.connectBidirectional(nodeIdFor("c"), nodeIdFor("left"), 0.75)
  const links = [
    { namespace: "lab", recordId: "left", causedById: "c", connections: [], connectionTypes: [] },
  ]
  const window = { ...sampleWindow, links }
  const scope = { namespace: "lab", graph }
  const result = discoverCausalPatterns(window, [targets], "StrictRepeatedWindows", scope)
  expect(result.extraction.edges.map((e) => e.weight)).toStrictEqual([0.75, 0])
  expect(result.patterns).toStrictEqual(discoverCausalPatterns(window, [targets]).patterns)
  expect(() =>
    discoverCausalPatterns(window, [], undefined, { ...scope, namespace: "other" }),
  ).toThrow()
})

test("the same 5000-edge prefix is shared by every group, even when all edges become internal", () => {
  const records = Array.from({ length: 322 }, (_, i) => point("n" + i, i))
  const window = { ...sampleWindow, records }
  const ids = records.map((r) => r.id)
  const split = discoverCausalPatterns(window, [
    together(
      ids.filter((_, i) => i % 2 === 0),
      "even",
    ),
    together(
      ids.filter((_, i) => i % 2 === 1),
      "odd",
    ),
  ])
  expect(split.extraction.edges).toHaveLength(5000)
  expect(split.extraction.omittedTemporalEdges).toBe(16)
  expect(split.patterns).toHaveLength(2)
  const accepted = split.extraction.edges.filter(
    (e) => Number(e.support.causeId.slice(1)) % 2 !== Number(e.support.effectId.slice(1)) % 2,
  )
  expect(split.patterns.reduce((total, p) => total + p.score.assessment.support, 0)).toBe(
    accepted.length,
  )
  expect(split.patterns.map((p) => p.score.evidence.competingOutcomes)).toStrictEqual([0, 0])
  const one = discoverCausalPatterns(window, [together(ids)])
  expect(one.patterns).toHaveLength(0)
  expect(one.averageStrength).toBe(0)
  expect(one.extraction).toStrictEqual(split.extraction)
})

test("temporal-only groups do not add to a cause's explicit competition", () => {
  const links = ["left", "right"].map((recordId) => ({
    namespace: "lab",
    recordId,
    causedById: "c",
    connections: [],
    connectionTypes: [],
  }))
  const window = { ...sampleWindow, links, records: [...sampleWindow.records, point("other", 1)] }
  const result = discoverCausalPatterns(window, [targets])
  const explicit = result.patterns.find((p) => p.effectBeliefId !== null)
  const temporal = result.patterns.find((p) => p.effectBeliefId === null)
  expect(explicit?.score.evidence.competingSupport).toBe(0)
  expect(temporal?.score.evidence.competingSupport).toBe(2)
  expect(temporal?.score.evidence.competingOutcomes).toBe(1)
  expect(result.blockedEvidence).toBe(1)
  expect(result.blockedCompetition).toBe(0)
})

test("identity is structural across belief, orphan, separator and escape spellings", () => {
  const keys = new Set<string>()
  const names = [
    "orphan:c",
    "c",
    "\\u2192",
    "→",
    "→→",
    "one:two",
    "one→two",
    "中",
    "__proto__",
    '["c",null]',
    "\ue000",
    "\u{10000}",
  ]
  for (const left of names) {
    const cause = together(["c"], left)
    const result = discoverCausalPatterns(sampleWindow, [cause, targets])
    expect(result.patterns).toHaveLength(1)
    for (const p of result.patterns) keys.add(p.key)
  }
  for (const p of discoverCausalPatterns(sampleWindow, [targets]).patterns) keys.add(p.key)
  expect(keys.size).toBe(names.length + 1)
})

test("malformed resolutions and missing or reused evidence cannot pool support", () => {
  const h = targets.hypotheses[0]
  const competing = together(["left", "right"], "opposed", ["right"])
  const second = competing.hypotheses[1]
  if (!h || !second) throw new Error("Missing hypotheses")
  const sparse: string[] = []
  sparse.length = 2
  sparse[1] = "right"
  const getter = Object.defineProperty(["left", "right"], 0, { get: () => "left" })
  const change = (edit: Partial<typeof h>) => ({ ...targets, hypotheses: [{ ...h, ...edit }] })
  for (const beliefs of [
    [targets, targets],
    [targets, together(["right"], "other")],
    [together(["missing"])],
    [{ ...targets, namespace: "other" }],
    [{ ...targets, beliefId: "" }],
    [{ ...targets, winnerId: null }],
    [{ ...targets, hypotheses: [] }],
    [{ ...targets, at: 0 }],
    [{ ...competing, winnerId: second.id }],
    [{ ...competing, state: "singleton" }],
    [change({ id: "forged" })],
    [change({ beliefId: "other" })],
    [change({ prototypeRecordIds: ["left"] })],
    [change({ prototypeRecordIds: sparse })],
    [change({ prototypeRecordIds: getter })],
    [change({ score: Number.NaN })],
    [change({ score: -1 })],
    [Object.create(targets) as unknown],
    Object.defineProperty([targets], 0, { get: () => targets }),
  ]) {
    expect(() => discoverCausalPatterns(sampleWindow, beliefs as BeliefResolution[])).toThrow()
  }
  expect(() =>
    discoverCausalPatterns({ ...sampleWindow, records: [] }, [], "bad" as never),
  ).toThrow()
})

test("a forced three-way conflict cannot be relabelled to manufacture stable evidence", () => {
  const namespace = "lab"
  const evidence = ["a", "b", "x", "y"].map((id) => ({
    namespace,
    id,
    createdAt: 0,
    confidence: id === "a" || id === "b" ? 1 : 0,
    supportMass: 1,
    conflictMass: 0,
  }))
  const belief = resolveBelief({
    group: { namespace, beliefId: "claim", at: 1, evidence },
    previous: null,
    contradictions: [
      { left: "a", right: "x" },
      { left: "b", right: "x" },
    ],
    opposingIds: [],
  })
  const records = ["a", "b", "x", "y", "e", "f", "g", "h", "j", "k"].map((id) => point(id))
  const links = ["a", "b"].map((recordId) => ({
    namespace,
    recordId,
    causedById: "e",
    connections: [],
    connectionTypes: [],
  }))
  const window = { namespace, records, links }
  const first = belief.hypotheses[0]
  if (!first) throw new Error("Missing split")
  expect(belief.hypotheses).toHaveLength(3)
  expect(belief.state).toBe("unresolved")
  expect(discoverCausalPatterns(window, [belief]).rejected).toBe(2)
  expect(() =>
    discoverCausalPatterns(window, [
      { ...belief, state: "resolved", winnerId: first.id, stability: 1 },
    ]),
  ).toThrow()
})

test("decimal scores cannot cross the f32 uncertainty boundary during regrouping", () => {
  const namespace = "lab"
  const evidence = ["a", "b", "x"].map((id) => ({
    namespace,
    id,
    createdAt: 0,
    confidence: id === "x" ? 0.8 : 0.9,
    supportMass: 0,
    conflictMass: 0,
  }))
  const belief = resolveBelief({
    group: { namespace, beliefId: "claim", at: 0, evidence },
    previous: null,
    contradictions: [
      { left: "a", right: "x" },
      { left: "b", right: "x" },
    ],
    opposingIds: [],
  })
  const records = ["a", "b", "x", "e", "f", "g", "h", "j", "k", "l"].map((id) => point(id))
  const links = ["a", "b"].map((recordId) => ({
    namespace,
    recordId,
    causedById: "e",
    connections: [],
    connectionTypes: [],
  }))
  const window = { namespace, records, links }
  const first = belief.hypotheses[0]
  if (!first) throw new Error("Missing split")
  expect(belief.state).toBe("unresolved")
  expect(discoverCausalPatterns(window, [belief]).rejected).toBe(2)
  const hypotheses = belief.hypotheses.map((h, i) => ({ ...h, score: i ? 0.8 : 0.9 }))
  expect(() =>
    discoverCausalPatterns(window, [
      { ...belief, state: "resolved", score: 0.9, winnerId: first.id, stability: 1, hypotheses },
    ]),
  ).toThrow()
})
