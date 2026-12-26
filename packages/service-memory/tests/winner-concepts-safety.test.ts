import { expect, test } from "vite-plus/test"
import winnerIssues from "../../../fixtures/golden/phase-4/winner-issues.json" with { type: "json" }
import {
  BeliefRound,
  CausalHistory,
  discoverConcepts,
  type BeliefRoundInput,
  type WinnerVerdict,
} from "../src/index.ts"
import { f32Hex } from "./float-fixture.ts"
import { decide, repeatRound, winnerInput } from "./winner-input.ts"

function sample(issue: string, name = "modified") {
  const entry = winnerIssues.cases.find((c) => c.issue === issue && c.name === name)
  if (!entry) throw new Error(issue)
  return entry
}

for (const { issue, name, input, expected } of winnerIssues.cases) {
  test("winning members survive upstream diagnostics " + issue + " " + name, () => {
    const round = repeatRound(winnerInput(input))
    expect(
      round.beliefs.map((b) => b.hypotheses.find((h) => h.id === b.winnerId)?.prototypeRecordIds),
    ).toStrictEqual(expected.winners)
    const {
      discovery: { candidates },
      excluded,
    } = round.discoverConcepts(decide(round))
    if (issue === "UP-106") {
      expect(expected.candidates.map((c) => [c.state, c.score, c.shellTerms.length])).toStrictEqual(
        name === "control" ? [] : [["stable", "3f41002d", 23]],
      )
      expect(candidates).toStrictEqual([])
    } else if (issue === "UP-107") {
      const raw = expected.candidates[0]
      expect([raw?.state, raw?.supportMass, raw?.score]).toStrictEqual(
        name === "control"
          ? ["candidate", "00000000", "3f070a3e"]
          : ["stable", "40000000", "3f60a3d6"],
      )
      expect(raw?.recordIds).toStrictEqual(["a", "b", "c", "d"])
      const candidate = candidates[0]
      if (!candidate) throw new Error("missing winner-only candidate")
      expect([
        candidate.state,
        candidate.supportMass,
        f32Hex(candidate.abstractionScore),
        candidate.recordIds,
      ]).toStrictEqual(["candidate", 0, "3f070a3e", ["a", "c"]])
      expect(round.beliefs.map((b) => b.supportMass)).toStrictEqual(
        name === "control" ? [0, 0] : [1, 1],
      )
    } else {
      expect([expected.candidates[0]?.state, expected.candidates[0]?.score]).toStrictEqual([
        "stable",
        "3f5ae147",
      ])
      expect(excluded).toStrictEqual(
        name === "control"
          ? []
          : [{ beliefId: round.beliefs[0]?.beliefId, reason: "refutedRecord" }],
      )
      expect(candidates.map((c) => c.state)).toStrictEqual(name === "control" ? ["stable"] : [])
    }
  })
}

test("world verdicts require one own-data decision per current winner, even before stability", () => {
  const input = winnerInput(sample("UP-107").input)
  const round = new BeliefRound(input)
  const [first, second] = decide(round)
  if (!first || !second) throw new Error("missing winners")
  let read = false
  const accessor = {
    ...first,
    get worldVerdict() {
      read = true
      return first.worldVerdict
    },
  }
  const sparse: WinnerVerdict[] = []
  sparse.length = 2
  for (const rows of [
    [],
    [first],
    [first, first, second],
    [first, second, { ...first, beliefId: "lost" }],
    [{ ...first, namespace: "other" }, second],
    [{ ...first, winnerId: second.winnerId }, second],
    [{ ...first, worldVerdict: "invalid" }, second],
    [accessor, second],
    [first, { ...second, tag: "extra" }],
    sparse,
  ])
    expect(() => round.discoverConcepts(rows as WinnerVerdict[])).toThrow()
  expect(read).toBe(false)
  expect(round.discoverConcepts([second, first]).discovery.seedsFound).toBe(0)
  const changed = new BeliefRound(
    {
      ...input,
      records: input.records.map((x) => ({
        ...x,
        record: { ...x.record, confidence: Math.fround(1 - x.record.confidence), supportMass: 0 },
      })),
    },
    round,
  )
  expect(changed.report.revisions).toBe(2)
  expect(() => changed.discoverConcepts([first, second])).toThrow()
})

test("omit unresolved groups, accept no verdict for them, never infer external confirmation", () => {
  const source = sample("UP-107").input
  const input = winnerInput({
    ...source,
    records: source.records.map((r) => ({ ...r, confidence: "3f000000", supportMass: 0 })),
  })
  const round = repeatRound(input)
  expect(round.report.unresolved).toBe(2)
  expect(round.discoverConcepts([]).discovery.seedsFound).toBe(0)
  expect(() => round.discoverConcepts(decide(repeatRound(winnerInput(source))))).toThrow()
  const ready = repeatRound(winnerInput(sample("UP-108", "control").input))
  const [a, b] = decide(ready)
  if (!a || !b) throw new Error("missing winners")
  expect(ready.discoverConcepts([{ ...a, worldVerdict: "Refuted" }, b]).excluded).toStrictEqual([
    { beliefId: a.beliefId, reason: "refutedBelief" },
  ])
  const { candidates } = ready.discoverConcepts([
    b,
    { ...a, worldVerdict: "EvidenceDebt" },
  ]).discovery
  expect(candidates[0]?.unverifiedBeliefIds).toStrictEqual([a.beliefId])
})

test("one refuted winner beyond the three grouping labels suffices, a refuted loser does not", () => {
  for (const id of ["a", "b"]) {
    const input = sample("UP-107").input
    const rows = input.records.map((r) => ({
      ...r,
      tags: ["a", "b", r.id < "c" ? "c1" : "c2", ...(r.id === id ? ["consequence-refute"] : [])],
    }))
    const round = repeatRound(winnerInput({ ...input, records: rows }))
    for (const r of rows) r.tags.length = 0
    const { excluded, discovery } = round.discoverConcepts(decide(round))
    expect(excluded.map((x) => x.reason)).toStrictEqual(id === "a" ? ["refutedRecord"] : [])
    expect(discovery.candidates.length).toBe(id === "a" ? 0 : 1)
  }
})

test("unrepresentable concept labels are reported without suppressing independent seeds", () => {
  const source = sample("UP-108", "control").input.records
  for (const [semanticType, label] of [
    ["fact#2", "x"],
    ["a:b", "x"],
    [" ", "x"],
    ["fact", "x,y"],
    ["fact", "x:y"],
    ["fact", "x\0"],
  ] as const) {
    const records = [
      ...source,
      ...source.slice(0, 2).map((r) => ({ ...r, semanticType, tags: [label], id: "z" + r.id })),
    ]
    const round = repeatRound(winnerInput({ records }))
    const { discovery, excluded } = round.discoverConcepts(decide(round))
    expect(excluded).toStrictEqual([
      { beliefId: round.beliefs[2]?.beliefId, reason: "ambiguousLabel" },
    ])
    expect(discovery.candidates[0]?.state).toBe("stable")
  }
})

function policyEvidence(input: BeliefRoundInput, round: BeliefRound) {
  const records = input.records.map(
    ({
      record: {
        row: { graph },
        semanticType,
      },
      createdAt,
    }) => ({
      ...graph.record,
      semanticType,
      tags: graph.record.tags ?? [],
      strength: graph.strength,
      createdAt,
    }),
  )
  const origins = input.records.map(
    ({
      record: {
        row: {
          graph: {
            record: { id, namespace },
            sourceType,
          },
        },
        confidence,
      },
    }) => ({ id, namespace, sourceType, confidence }),
  )
  const window = { namespace: input.namespace, records, links: [] }
  const history = new CausalHistory(input.namespace)
  history.discover(window, round.beliefs)
  const { candidates } = round.discoverConcepts(decide(round)).discovery
  return { history, window, origins, candidates }
}

test("policy validation uses winning support and membership and rejects refuted sources", () => {
  const source = sample("UP-107").input
  const records = source.records.map((r) => ({
    ...r,
    supportMass: ["a", "c"].includes(r.id) ? 4 : 1,
  }))
  const input = winnerInput({ ...source, records })
  const round = repeatRound(input)
  const { history, window, origins, candidates } = policyEvidence(input, round)
  const concept = candidates[0]
  if (!concept) throw new Error("missing stable concept")
  expect([concept.state, concept.supportMass]).toStrictEqual(["stable", 8])
  const snapshot = { at: input.at, window, origins, beliefs: round.beliefs, concepts: candidates }
  history.policyHints(snapshot)
  for (const altered of [
    { ...concept, supportMass: 10 },
    { ...concept, recordIds: ["a", "b", "c", "d"] },
  ])
    expect(() => history.policyHints({ ...snapshot, concepts: [altered] })).toThrow()
  const scar = {
    ...window,
    records: window.records.map((r) =>
      r.id === "c" ? { ...r, tags: [...r.tags, "consequence-refute"] } : r,
    ),
  }
  history.discover(scar, round.beliefs)
  expect(() => history.policyHints({ ...snapshot, window: scar })).toThrow()
})

test("direct concept projections cannot override a refutation tag by marking their belief confirmed", () => {
  const input = sample("UP-108").input
  const records = input.records.map(({ id, content, tags }) => ({
    id,
    content,
    tags,
    namespace: "ops",
  }))
  const beliefs = [
    ["a", "b"],
    ["c", "d"],
  ].map((recordIds, i) => ({
    namespace: "ops",
    beliefId: "b" + i,
    semanticType: "fact",
    tags: ["common"],
    state: "singleton" as const,
    worldVerdict: "Confirmed" as const,
    stability: 2,
    confidence: 0.9,
    supportMass: 4,
    recordIds,
  }))
  const result = discoverConcepts({ namespace: "ops", at: 100, records, beliefs })
  expect(result.seedsFound).toBe(1)
  expect(result.candidates).toStrictEqual([])
})
