import windows from "../../../fixtures/golden/phase-4/concept-window.json" with { type: "json" }
import { expect, test } from "vite-plus/test"
import {
  discoverConcepts,
  surfaceConcepts,
  type ConceptCandidate,
  type ConceptSurfaceOptions,
} from "../src/index.ts"

function concept(namespace: string, id: string, record: string, score = 0.9): ConceptCandidate {
  return {
    namespace,
    id,
    key: [namespace, id, "fact", id, "12345678"].join(":"),
    semanticType: "fact",
    beliefIds: ["b-" + id + "-1", "b-" + id + "-2"],
    recordIds: [record],
    unverifiedBeliefIds: [],
    coreTerms: [id],
    shellTerms: [],
    tags: [id],
    supportMass: 4,
    confidence: 1,
    stability: 10,
    cohesion: 1,
    abstractionScore: score,
    state: "stable",
  }
}

const inspect = { namespace: "lab", mode: "inspect" } as const
const wanted = { ...inspect, recordId: "target" }
const example = concept("lab", "wanted", "target", 0.8)

test("an unrelated global or namespace window cannot hide a scoped record", () => {
  for (const { input, expected } of windows.cases) {
    const rows = input.rows.map((row) => {
      const item = concept(row.namespace, row.id, row.recordId, row.score)
      expect(item.key).toBe(row.key)
      return item
    })
    expect(surfaceConcepts(rows, { ...inspect, namespace: null }).map((c) => c.id)).toStrictEqual(
      expected.global,
    )
    expect(surfaceConcepts(rows, inspect).map((c) => c.id)).toStrictEqual(expected.local)
    const matching = surfaceConcepts(rows, {
      ...inspect,
      namespace: input.namespace,
      recordId: input.recordId,
    })
    expect(matching.map((c) => c.id)).toStrictEqual(["wanted"])
    expect(expected.matching).toStrictEqual(expected.global.includes("wanted") ? ["wanted"] : [])
  }
})

test("record filters require an exact namespace and never borrow another namespace's evidence", () => {
  const foreign = concept("else", "foreign", "target")
  const all = [foreign, example, concept("lab", "different", "target ")]
  expect(surfaceConcepts(all, wanted).map((row) => row.id)).toStrictEqual(["wanted"])
  expect(surfaceConcepts(all, { ...wanted, namespace: "else" }).map((row) => row.id)).toStrictEqual(
    ["foreign"],
  )
  expect(() => surfaceConcepts(all, { ...wanted, namespace: null })).toThrow()
  expect(() => surfaceConcepts(all, { ...wanted, recordId: "" })).toThrow()
  expect(surfaceConcepts(all, { ...wanted, namespace: "lab " })).toStrictEqual([])
})

test("absence of an enabled mode and a zero limit skip candidate access", () => {
  let reads = 0
  const observed = {
    ...example,
    get key() {
      reads++
      return example.key
    },
  }
  for (const options of [
    { namespace: null },
    { ...wanted, mode: "off" as const },
    { ...inspect, limit: 0 },
  ])
    expect(surfaceConcepts([observed], options)).toStrictEqual([])
  expect(reads).toBe(0)
  expect(surfaceConcepts([observed], wanted).length).toBe(1)
  expect(reads).toBe(1)
})

test("snapshot provenance and keep unverified beliefs in the inspection output", () => {
  const records = ["north", "south"].map((id) => ({
    namespace: "lab",
    id,
    content: "Orchard gate",
    tags: ["orchard"],
  }))
  const data = discoverConcepts({
    namespace: "lab",
    at: 0,
    records,
    beliefs: records.map(({ id, namespace, tags }) => ({
      namespace,
      beliefId: id,
      semanticType: "fact",
      tags,
      state: "singleton",
      worldVerdict: id === "north" ? "EvidenceDebt" : "Confirmed",
      stability: 4,
      confidence: 1,
      supportMass: 2,
      recordIds: [id],
    })),
  })
  const shown = surfaceConcepts(data.candidates, { ...inspect, recordId: "south" })
  const row = shown[0]
  if (!row) throw new Error("Expected an inspectable concept")
  expect(row.clusterSize).toBe(2)
  expect(row.unverifiedBeliefIds).toStrictEqual(["north"])
  Reflect.set(row.beliefIds, 0, "changed")
  Reflect.set(row.tags, 0, "changed")
  Reflect.set(row.unverifiedBeliefIds, 0, "changed")
  expect(data.candidates[0]?.beliefIds).toStrictEqual(["north", "south"])
  expect(data.candidates[0]?.unverifiedBeliefIds).toStrictEqual(["north"])
  expect(data.candidates[0]?.tags).toStrictEqual(["orchard"])
})

test("a record cap applies among all matching candidates and preserves f32 ranking", () => {
  const rows = Array.from({ length: 40 }, (_, i) =>
    concept("lab", "item-" + i, i < 30 ? "other" : "target", 1 - i * 0.005),
  )
  const view = surfaceConcepts(rows.toReversed(), { ...wanted, limit: 1000 })
  expect(view.map((row) => row.id)).toStrictEqual(["item-30", "item-31", "item-32"])
  const tiny = concept("lab", "a", "target", 0.8)
  expect(surfaceConcepts([example, tiny], { ...wanted, limit: 1 })[0]?.id).toBe("a")
  expect(
    surfaceConcepts([{ ...example, abstractionScore: 0.8 + 1e-10 }, tiny], {
      ...wanted,
      limit: 1,
    })[0]?.id,
  ).toBe("a")
})

test("never hide conflicting identities, fabricated debt, duplicate provenance or invalid scores", () => {
  const invalid = [
    { ...example, unverifiedBeliefIds: ["foreign"] },
    { ...example, unverifiedBeliefIds: [example.beliefIds[0] ?? "", example.beliefIds[0] ?? ""] },
    { ...example, recordIds: ["target", "target"] },
    { ...example, beliefIds: ["id", "id"] },
    { ...example, abstractionScore: Infinity },
    { ...example, confidence: NaN },
    { ...example, supportMass: 1e39 },
    { ...example, namespace: "lab\0" },
    { ...example, coreTerms: ["\ud800"] },
  ]
  for (const row of invalid) expect(() => surfaceConcepts([row], inspect)).toThrow()
  for (const row of [
    { ...example, id: "other" },
    { ...example, key: "other" },
  ])
    expect(() => surfaceConcepts([example, row], inspect)).toThrow()
})

test("optional filters cannot be masked by an accessor or an inherited value", () => {
  const options: ConceptSurfaceOptions = {
    get namespace() {
      Reflect.deleteProperty(this, "recordId")
      return "lab"
    },
    mode: "limited",
  }
  Object.defineProperty(options, "recordId", { value: "different", configurable: true })
  expect(() => surfaceConcepts([example], options)).toThrow()
  const inherited = { ...inspect }
  Object.setPrototypeOf(inherited, { limit: 0 })
  expect(() => surfaceConcepts([example], inherited)).toThrow()
  for (const invalid of [
    {},
    { ...inspect, limit: 1.1 },
    { ...wanted, limit: -1 },
    { ...wanted, limit: 2 ** 53 },
    { ...wanted, recordId: undefined },
    { ...wanted, mode: "on" },
  ])
    expect(() => Reflect.apply(surfaceConcepts, undefined, [[example], invalid])).toThrow()
})

test("copy each candidate before reading the next array entry", () => {
  const debt = [...example.beliefIds]
  const earlier = { ...example, namespace: "else", unverifiedBeliefIds: debt }
  const pool = [earlier, concept("lab", "other", "second")]
  Object.defineProperty(pool, 1, {
    get() {
      earlier.namespace = "lab"
      debt.length = 0
      return concept("lab", "other", "second")
    },
  })
  const rows = surfaceConcepts(pool, { namespace: null, mode: "inspect" })
  const first = rows.find((item) => item.id === example.id)
  expect(first?.namespace).toBe("else")
  expect(first?.unverifiedBeliefIds).toStrictEqual(example.beliefIds)
})

test("snapshot candidate arrays before sibling getters and as each getter returns", () => {
  const debt = [...example.beliefIds]
  const sources = ["different"]
  const tags = ["original"]
  const row = {
    ...example,
    unverifiedBeliefIds: debt,
    recordIds: sources,
    get tags() {
      debt.length = 0
      sources[0] = "target"
      return tags
    },
    get supportMass() {
      tags[0] = "changed"
      return example.supportMass
    },
  }
  const item = surfaceConcepts([row], inspect)[0]
  expect(item?.recordIds).toStrictEqual(["different"])
  expect(item?.unverifiedBeliefIds).toStrictEqual(example.beliefIds)
  expect(item?.tags).toStrictEqual(["original"])
})

test("nested provenance lists require plain data entries", () => {
  const debt = [...example.beliefIds]
  const ids = ["different"]
  Object.defineProperty(ids, 0, {
    get() {
      debt.length = 0
      return "target"
    },
  })
  expect(() =>
    surfaceConcepts([{ ...example, recordIds: ids, unverifiedBeliefIds: debt }], wanted),
  ).toThrow()
  expect(debt).toStrictEqual(example.beliefIds)
})
