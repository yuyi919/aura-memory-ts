import { expect, test } from "vite-plus/test"
import {
  inspectBeliefs,
  resolveBelief,
  type BeliefObservation,
  type BeliefInspectionInput,
} from "../src/index.ts"

function observation(beliefId: string): BeliefObservation {
  return {
    namespace: "lab",
    beliefId,
    key: "lab:label-" + beliefId + ":fact",
    state: "singleton",
    volatility: 0,
    stability: 1,
    conflictMass: 0,
    recordIds: [beliefId],
  }
}
const tagsFor = (id: string, ...tags: string[]) => ({ namespace: "lab", id, tags })
function separate(n: number): BeliefInspectionInput {
  const beliefs = Array.from({ length: n }, (_, i) => observation("b" + i))
  return { namespace: "lab", beliefs, records: beliefs.map((b) => tagsFor(b.beliefId, b.beliefId)) }
}

test("report all components regardless of the independent display cap", () => {
  for (const n of [20, 21, 101]) {
    const input = separate(n)
    const snapshot = inspectBeliefs(input)
    expect(snapshot.clusters.length).toBe(20)
    expect(snapshot.summary.contradictionClusterCount).toBe(n)
    for (const limit of [0, 1, 20, 21, 100, 101, 200]) {
      const view = inspectBeliefs({ ...input, limit })
      expect(view.summary).toStrictEqual(snapshot.summary)
      expect(view.clusters.length).toBe(Math.min(limit, n, 100))
    }
  }
})

test("pair each key with the sorted ID, even when DFS visits the third node second", () => {
  const a = { ...observation("a"), key: "lab:z:fact", volatility: 0.9 }
  const b = { ...observation("b"), key: "lab:x:fact", volatility: 0.9 }
  const c = { ...observation("c"), key: "lab:y:fact", volatility: 0.4 }
  const records = [tagsFor("a", "t", "t"), tagsFor("b", "t"), tagsFor("c", "t")]
  const view = inspectBeliefs({ namespace: "lab", beliefs: [b, c, a], records })
  expect(view.clusters[0]?.beliefIds).toStrictEqual(["a", "b", "c"])
  expect(view.clusters[0]?.beliefKeys).toStrictEqual([a.key, b.key, c.key])
  expect(view.clusters[0]?.sharedTags).toStrictEqual(["t"])
  expect(view.summary.avgVolatility).toBe(0.7333333492279053)
  expect(view.clusters[0]?.avgVolatility).toBe(0.7333332896232605)
  expect(
    inspectBeliefs({ namespace: "lab", beliefs: [c, a, b], records: records.toReversed() }),
  ).toStrictEqual(view)
})

test("scope comes from explicit namespaces, including names with a colon", () => {
  const namespace = "org:west"
  const b = { ...observation("a"), namespace, key: "org:west:pear:fact" }
  const r = { ...tagsFor("a", "pear"), namespace }
  const input = { namespace, beliefs: [b], records: [r] }
  expect(inspectBeliefs(input).clusters[0]?.namespace).toBe(namespace)
  for (const foreign of ["org", "org:east"]) {
    expect(() => inspectBeliefs({ ...input, namespace: foreign })).toThrow()
    expect(() => inspectBeliefs({ ...input, beliefs: [{ ...b, namespace: foreign }] })).toThrow()
    expect(() => inspectBeliefs({ ...input, records: [{ ...r, namespace: foreign }] })).toThrow()
  }
  expect(() => inspectBeliefs({ namespace: "org\0west", beliefs: [], records: [] })).toThrow()
})

test("require grounded, unique record and belief identities", () => {
  const a = observation("a")
  const b = observation("b")
  const r = tagsFor("a", "x")
  const records = [r, tagsFor("b")]
  const input = { namespace: "lab", beliefs: [a, b], records }
  expect(() => inspectBeliefs({ ...input, records: [...records, r] })).toThrow()
  expect(() => inspectBeliefs({ ...input, records: [r] })).toThrow()
  expect(() => inspectBeliefs({ ...input, beliefs: [a, { ...b, key: a.key }] })).toThrow()
  expect(() => inspectBeliefs({ ...input, beliefs: [a, { ...b, beliefId: "a" }] })).toThrow()
  for (const bad of [" ", "a\0b", "\ud800"]) {
    expect(() => inspectBeliefs({ ...input, beliefs: [{ ...a, beliefId: bad }] })).toThrow()
    expect(() => inspectBeliefs({ ...input, records: [...records, tagsFor(bad)] })).toThrow()
  }
  expect(() => inspectBeliefs({ ...input, records: [...records, tagsFor("other", " ")] })).toThrow()
})

test("invalid stability, volatility and masses never reach the summary", () => {
  const a = observation("a")
  const inspect = (row: BeliefObservation) =>
    inspectBeliefs({ namespace: "lab", beliefs: [row], records: [tagsFor("a")] })
  for (const stability of [-1, 1.5, 2 ** 24 + 1, Infinity])
    expect(() => inspect({ ...a, stability })).toThrow()
  for (const volatility of [-0.1, 1 + Number.EPSILON, NaN])
    expect(() => inspect({ ...a, volatility })).toThrow()
  for (const conflictMass of [-1, Number.MAX_VALUE, NaN, Infinity])
    expect(() => inspect({ ...a, conflictMass })).toThrow()
  expect(() => inspect({ ...a, recordIds: [] })).toThrow()
  expect(() => inspect({ ...a, state: "empty" })).toThrow()
  expect(() => inspect({ ...a, state: "empty", recordIds: [] })).toThrow()
  expect(() =>
    inspectBeliefs({
      namespace: "lab",
      records: [tagsFor("a")],
      beliefs: [a, observation("b")].map((b) => ({ ...b, recordIds: ["a"], conflictMass: 3e38 })),
    }),
  ).toThrow()
})

test("an inherited or invalid limit cannot change visibility", () => {
  const input = { ...separate(2) }
  for (const limit of [-1, 0.5, NaN, Infinity, 2 ** 53])
    expect(() => inspectBeliefs({ ...input, limit })).toThrow()
  Object.setPrototypeOf(input, { limit: 0 })
  expect(() => inspectBeliefs(input)).toThrow()
})

test("a filtered healthy belief cannot bridge unrelated candidates", () => {
  const a = observation("a"),
    b = observation("b"),
    c = observation("c")
  const input = {
    namespace: "lab",
    records: [tagsFor("a", "x"), tagsFor("b", "x", "y"), tagsFor("c", "y")],
    beliefs: [a, { ...b, stability: 2 }, c],
  }
  const report = inspectBeliefs(input)
  expect(report.summary.totalBeliefs).toBe(3)
  expect(report.summary.contradictionClusterCount).toBe(2)
  expect(report.clusters.map((cluster) => cluster.recordIds)).toStrictEqual([["a"], ["c"]])
  expect(inspectBeliefs({ ...input, beliefs: [a, b, c] }).clusters[0]?.recordIds).toStrictEqual([
    "a",
    "b",
    "c",
  ])
})

test("a tag cannot alias a record ID, or count twice in a single belief", () => {
  const beliefs = [observation("a"), observation("b"), observation("c")]
  const records = [tagsFor("a", "b", "b", "x"), tagsFor("b"), tagsFor("c", "x")]
  const result = inspectBeliefs({ namespace: "lab", beliefs, records })
  expect(result.clusters.length).toBe(2)
  expect(result.clusters[0]?.sharedTags).toStrictEqual(["x"])
  expect(result.clusters[0]?.beliefIds).toStrictEqual(["a", "c"])
})

test("inspect an unresolved result without writing the previous snapshot or inventing a winner", () => {
  const row = { namespace: "lab", createdAt: 0, confidence: 0.8, supportMass: 0, conflictMass: 0 }
  const group = {
    namespace: "lab",
    beliefId: "fruit",
    at: 0,
    evidence: [
      { ...row, id: "a" },
      { ...row, id: "b" },
    ],
  }
  const result = resolveBelief({
    group,
    contradictions: [{ left: "a", right: "b" }],
    opposingIds: [],
    previous: null,
  })
  const { namespace, beliefId, state, stability, conflictMass } = result
  const belief = {
    namespace,
    beliefId,
    state,
    stability,
    conflictMass,
    volatility: 0,
    key: "lab:fruit:fact",
    recordIds: result.hypotheses.flatMap((h) => h.prototypeRecordIds),
  }
  const input = Object.freeze({
    namespace,
    beliefs: [belief],
    records: [tagsFor("a", "fruit"), tagsFor("b", "fruit")],
  })
  const report = inspectBeliefs(input)
  expect(report.summary.unresolved).toBe(1)
  expect(report.clusters[0]?.recordIds).toStrictEqual(["a", "b"])
  expect(result.winnerId).toBe(null)
})

test("validate hidden inspection limits before reading an accessor", () => {
  const query = {
    ...separate(2),
    get namespace() {
      Reflect.deleteProperty(this, "limit")
      return "lab"
    },
  }
  Object.defineProperty(query, "limit", { value: 0, configurable: true })
  expect(() => inspectBeliefs(query)).toThrow()
})

test("a sibling getter cannot reassign the records behind an observed belief", () => {
  const base = separate(2)
  const recordIds = ["b0"]
  const a = {
    ...observation("b0"),
    recordIds,
    get stability() {
      recordIds[0] = "b1"
      return 1
    },
  }
  expect(inspectBeliefs({ ...base, beliefs: [a, observation("b1")] })).toStrictEqual(
    inspectBeliefs(base),
  )
})

test("the inspection tag index uses the original labels supplied on the record", () => {
  const base = separate(2)
  const tags = ["b0"]
  const a = {
    namespace: "lab",
    tags,
    get id() {
      tags[0] = "b1"
      return "b0"
    },
  }
  expect(inspectBeliefs({ ...base, records: [a, tagsFor("b1", "b1")] })).toStrictEqual(
    inspectBeliefs(base),
  )
})
