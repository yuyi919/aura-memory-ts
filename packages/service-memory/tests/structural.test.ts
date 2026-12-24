import { Clock, Effect, Layer } from "effect"
import { expect, test } from "vite-plus/test"
import graph from "../../../fixtures/golden/phase-2/relation-graph.json" with { type: "json" }
import recall from "../../../fixtures/golden/phase-2/relation-recall.json" with { type: "json" }
import { clockAt } from "./clock.ts"
import {
  DefaultNoopLlmLayer,
  makeStructuralGraph,
  makeTemporalMemory,
  remember,
  recallAsOf,
  createMemory,
  makeMultiSignalAlgorithm,
  InMemoryStorage,
} from "../src/index.ts"

test("the real corpus covers reversed, dual-role, missing and late anchors", () => {
  expect(graph.cases).toHaveLength(5)
  expect(graph.cases.map((c) => c.input.records).flat()).toHaveLength(18)
  expect(graph.cases.map((c) => c.expected.relations).flat()).toHaveLength(10)
  expect(graph.cases.map((c) => c.expected.persons).flat()).toHaveLength(5)
  expect(
    graph.cases
      .map((c) => c.expected.nodes)
      .flat()
      .map((n) => n.connections)
      .flat(),
  ).toHaveLength(20)
  expect(recall.cases).toHaveLength(21)
  expect(recall.cases.flatMap((c) => c.expected)).toHaveLength(63)
})

test.each(graph.cases)(
  "matches both stored directions, public edges and personal inspection, $name",
  ({ input, expected }) => {
    const { namespace, records } = input
    expect(makeStructuralGraph(namespace, records)).toStrictEqual(expected)
    expect(makeStructuralGraph(namespace, [...records].reverse())).toStrictEqual(expected)
  },
)

test.each([true, false])(
  "replays real historical pages with structural expansion %s",
  (expandConnections) => {
    const { namespace, records, minStrength, recencyBoostMax } = recall
    const { nodes } = makeStructuralGraph(namespace, records)
    const layer = makeTemporalMemory({
      nodes,
      expandConnections,
      minStrength,
      trust: { recencyBoostMax },
    }).pipe(Layer.provide(DefaultNoopLlmLayer))
    return Effect.runPromise(
      Effect.gen(function* () {
        for (const { record } of records) yield* remember(record)
        for (const { input, expected } of recall.cases)
          if (input.expandConnections === expandConnections) {
            const { at, query, limit } = input
            const rows = yield* recallAsOf({ namespace, at, query, limit })
            expect(
              rows.map(({ record, score }) => ({ id: record.id, score })),
              query,
            ).toStrictEqual(expected)
          }
      }).pipe(Effect.provideService(Clock.Clock, clockAt(1700000000000)), Effect.provide(layer)),
    )
  },
)

const namespace = "lab"
function doc(id: string, ...tags: string[]) {
  return { record: { namespace, id, content: "x", tags } }
}

test("a hidden member cannot bridge the profile and a project", async () => {
  const profile = doc("p", "user-profile", "route")
  const bridge = {
    record: { ...doc("b").record, validFrom: 100 },
    familyRelation: "family.sister",
    projectId: "lab",
  }
  const project = { ...doc("t", "research-project"), projectId: "lab" }
  const records = [profile, bridge, project]
  const { nodes } = makeStructuralGraph(namespace, records)
  const memory = createMemory(
    Layer.merge(InMemoryStorage, makeMultiSignalAlgorithm({ nodes, expandConnections: true })),
  )
  try {
    for (const { record } of records) await memory.remember(record)
    const ids = async (at: number) =>
      (await memory.recall({ namespace, query: "route", at, limit: 4 })).map((hit) => hit.record.id)
    expect(await ids(99)).toStrictEqual(["p"])
    expect(await ids(100)).toStrictEqual(["p", "b", "t"])
  } finally {
    await memory.close()
  }
})

test("an immutable input snapshot keeps equal-type members in UTF-8 ID order", () => {
  const profile = doc("self", "user-profile")
  const one = { ...doc("𐀀", "old"), familyRelation: "family." }
  const two = { ...doc("\ue000", "other"), familyRelation: "family." }
  const project = { ...doc("__proto__", "research-project"), projectId: "" }
  const task = { ...doc("constructor"), projectId: "" }
  const input = [profile, one, two, project, task]
  const snapshot = makeStructuralGraph(namespace, input)
  one.record.tags[0] = "changed"
  profile.record.id = "mutated"
  expect(snapshot.family?.profileRecordId).toBe("self")
  expect(snapshot.family?.relationTypes).toStrictEqual({ "family.": 2 })
  expect(snapshot.family?.members.map((m) => [m.recordId, m.tags])).toStrictEqual([
    ["\ue000", ["other"]],
    ["𐀀", ["old"]],
  ])
  expect(
    snapshot.relations.filter((r) => r.sourceRecordId === "__proto__").map((r) => r.targetRecordId),
  ).toStrictEqual(["constructor"])
})

test("ambiguous authorities and unscoped or malformed records never create a snapshot", () => {
  const profile = doc("self", "user-profile")
  const project = { ...doc("p", "research-project"), projectId: "x" }
  const foreign = { ...project, record: { ...project.record, namespace: "foreign" } }
  expect(() => makeStructuralGraph(namespace, [profile, doc("another", "user-profile")])).toThrow(
    /ambiguous profile/,
  )
  expect(() =>
    makeStructuralGraph(namespace, [project, { ...doc("q", "research-project"), projectId: "x" }]),
  ).toThrow(/ambiguous project/)
  expect(() => makeStructuralGraph(namespace, [profile, profile])).toThrow(/duplicate/)
  expect(() => makeStructuralGraph(namespace, [profile, foreign])).toThrow(/mixed/)
  expect(() => makeStructuralGraph(" ", [])).toThrow(/namespace/)
  expect(() => makeStructuralGraph(namespace, [{ ...profile, familyRelation: "\ud800" }])).toThrow()
  expect(() =>
    makeStructuralGraph(namespace, [
      { record: { ...profile.record, validFrom: 2, validUntil: 1 } },
    ]),
  ).toThrow()
  const untrusted = { ...project, weight: 1 }
  expect(() => makeStructuralGraph(namespace, [untrusted])).toThrow()
  expect(makeStructuralGraph(namespace, [])).toStrictEqual({
    nodes: [],
    relations: [],
    family: null,
    persons: [],
  })
})

test("ordinary writes cannot claim structural metadata", () =>
  Effect.runPromise(
    Effect.gen(function* () {
      const row = { namespace, id: "member", content: "x" }
      for (const input of [
        { ...row, projectId: "private" },
        { ...row, familyRelation: "family.sister" },
      ]) {
        expect((yield* Effect.flip(remember(input)))._tag).toBe("InputError")
      }
      expect(yield* remember(row)).toStrictEqual(row)
    }).pipe(Effect.provide(InMemoryStorage)),
  ))
