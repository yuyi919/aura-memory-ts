import observations from "../../../fixtures/golden/phase-4/concept-issues.json" with { type: "json" }
import { Schema } from "effect"
import { expect, test } from "vite-plus/test"
import { ConceptInput } from "../src/generated/memory.ts"
import {
  discoverConcepts,
  previewConsequence,
  resolveBelief,
  type ConceptBelief,
  type MemoryRecord,
} from "../src/index.ts"

const namespace = "lab"
const at = 100
const content = "Orchard gates open at nine every Monday"

function row(id: string, tags = ["orchard"]): MemoryRecord {
  return { namespace, id, content, tags }
}

function seed(beliefId: string, recordIds: string[], tags = ["orchard"]): ConceptBelief {
  return {
    namespace,
    beliefId,
    semanticType: "fact",
    tags,
    state: "singleton",
    worldVerdict: "Confirmed",
    stability: 6,
    confidence: 1,
    supportMass: 4,
    recordIds,
  }
}

const left = seed("north", ["a"])
const right = seed("south", ["b"])
const input = { namespace, at, records: [row("a"), row("b")], beliefs: [left, right] }

test("exclude refuted sources and preserve evidence debt independently of cluster stability", () => {
  for (const { input: raw, expected } of observations.cases) {
    const data = Schema.decodeUnknownSync(ConceptInput)(raw)
    const found = discoverConcepts(data)
    const refuted = data.beliefs.filter((b) => b.worldVerdict === "Refuted").length
    const upstream = expected.surfaced[0]
    if (!upstream) throw new Error("Expected a surfaced Rust observation")
    expect(upstream.state).toBe("stable")
    expect(upstream.refutedSources).toBe(refuted)
    expect(found.seedsFound).toBe(2 - refuted)
    if (refuted > 0) {
      expect(found.candidates).toStrictEqual([])
      continue
    }
    const candidate = found.candidates[0]
    expect(candidate?.id).toBe(upstream.id)
    expect(candidate?.abstractionScore).toBe(upstream.score)
    expect(candidate?.unverifiedBeliefIds).toStrictEqual(
      data.beliefs.filter((b) => b.worldVerdict === "EvidenceDebt").map((b) => b.beliefId),
    )
  }
})

test("maintaining consensus and later support cannot readmit a refuted belief", () => {
  const scope = { namespace, beliefId: left.beliefId }
  const submission = {
    group: {
      ...scope,
      at,
      evidence: [
        { namespace, id: "a", confidence: 1, supportMass: 4, conflictMass: 0, createdAt: 0 },
      ],
    },
    contradictions: [],
    opposingIds: [],
  }
  const first = resolveBelief({ ...submission, previous: null })
  if (!first.winnerId) throw new Error("Expected a winner")
  const resolution = resolveBelief({
    ...submission,
    previous: { ...scope, winnerId: first.winnerId, stability: first.stability },
  })
  const refuted = previewConsequence(
    { ...scope, worldVerdict: "EvidenceDebt" },
    { ...scope, consequence: "failed", trust: -1 },
  )
  const later = previewConsequence(refuted.next, { ...scope, consequence: "pass", trust: 1 })
  const { stability, state, confidence, supportMass } = resolution
  const suppressed = { ...left, ...later.next, stability, state, confidence, supportMass }
  expect(stability).toBe(2)
  const result = discoverConcepts({ ...input, beliefs: [suppressed, right] })
  expect(result.seedsFound).toBe(1)
  expect(result.candidates.length).toBe(0)
})

test("disjoint tag chains with one concept key cannot silently overwrite either source set", () => {
  const records: MemoryRecord[] = []
  const beliefs: ConceptBelief[] = []
  for (const side of ["east", "west"]) {
    for (let i = 0; i < 5; i++) {
      const tags = [side + "-" + i, side + "-" + (i + 1)]
      const ids = [side + "-" + i + "-0", side + "-" + i + "-1"]
      records.push(...ids.map((id) => row(id, tags)))
      beliefs.push(seed(side + "-" + i, ids, tags))
    }
  }
  const groups = ["east", "west"].map(
    (side) =>
      discoverConcepts({
        namespace,
        at,
        records,
        beliefs: beliefs.filter((b) => b.beliefId.startsWith(side)),
      }).candidates[0],
  )
  for (const group of groups) {
    expect(group?.state).toBe("stable")
    expect(group?.key).toBe("lab::fact:every,gates,monday,nine,open:f0888318")
    expect(group?.recordIds.length).toBe(10)
  }
  for (const order of [beliefs, beliefs.toReversed()])
    expect(() => discoverConcepts({ namespace, at, records, beliefs: order })).toThrow()
})

test("apply the cap to eligible seeds in each partition before counting pairs", () => {
  const beliefs = ["fact", "decision"].flatMap((semanticType) =>
    Array.from({ length: 84 }, (_, i) => ({
      ...left,
      semanticType,
      beliefId: semanticType + i.toString().padStart(2, "0"),
      stability: i > 79 ? 10 : 2,
      worldVerdict: i === 83 ? ("Refuted" as const) : ("Confirmed" as const),
    })),
  )
  const result = discoverConcepts({ ...input, beliefs })
  expect(result.seedsFound).toBe(166)
  expect(result.seedsCapped).toBe(6)
  expect(result.pairwiseComparisons).toBe(6320)
  expect(result.candidates.length).toBe(2)
  for (const candidate of result.candidates) {
    const ids = candidate.beliefIds
    expect(ids.length).toBe(80)
    expect(ids.includes(candidate.semanticType + "82")).toBe(true)
    expect(ids.includes(candidate.semanticType + "77")).toBe(false)
    expect(ids.includes(candidate.semanticType + "83")).toBe(false)
  }
  expect(discoverConcepts({ ...input, beliefs: beliefs.toReversed() })).toStrictEqual(result)
})

test("repeat references do not add documents, votes or tags", () => {
  const baseline = discoverConcepts(input)
  const repeated = { ...left, recordIds: ["a", "a"], tags: ["orchard", "orchard"] }
  expect(discoverConcepts({ ...input, beliefs: [right, repeated] })).toStrictEqual(baseline)
  const withoutDuplicate = discoverConcepts({
    ...input,
    beliefs: [left, right, seed("third", ["b"], ["third"])],
  })
  const actual = discoverConcepts({
    ...input,
    beliefs: [left, right, seed("third", ["b"], ["third", "third"])],
  })
  expect(actual).toStrictEqual(withoutDuplicate)
  expect(actual.candidates[0]?.recordIds).toStrictEqual(["a", "b"])
  expect(actual.candidates[0]?.tags).toStrictEqual(["orchard"])
})

test("fail closed on invalid records even outside the candidate set", () => {
  for (const bad of [
    { ...row("c"), namespace: "other" },
    { ...row("c"), validFrom: 101 },
    { ...row("c"), validUntil: 100 },
    { ...row("c"), validUntil: NaN },
    { ...row("c"), tags: ["\udfff"] },
    { ...row("c"), content: "\ud800" },
    row("a"),
    row("a\0"),
  ])
    expect(() => discoverConcepts({ ...input, records: [...input.records, bad] })).toThrow()
  for (const bad of [
    { ...left, namespace: "lab " },
    { ...left, recordIds: ["missing"] },
    { ...left, beliefId: right.beliefId },
    { ...left, semanticType: "fact:extra" },
    { ...left, semanticType: "fact#bogus" },
    { ...left, tags: [] },
    { ...left, tags: ["a,b"] },
    { ...left, confidence: Infinity },
    { ...left, supportMass: 1e39 },
    { ...left, stability: 2.5 },
    { ...left, worldVerdict: undefined },
    { ...left, state: "empty" as const },
  ])
    expect(() =>
      Reflect.apply(discoverConcepts, undefined, [{ ...input, beliefs: [bad, right] }]),
    ).toThrow()
  const large = input.beliefs.map((b) => ({ ...b, supportMass: 2e38 }))
  expect(() => discoverConcepts({ ...input, beliefs: large })).toThrow()
  const now = input.records.map((r) => ({ ...r, validFrom: at, validUntil: at + 1 }))
  expect(discoverConcepts({ ...input, records: now })).toStrictEqual(discoverConcepts(input))
})

test("snapshots do not reread verdicts or silently omit a hidden end time", () => {
  let reads = 0
  const changing = {
    ...left,
    get worldVerdict() {
      return ++reads === 1 ? ("Refuted" as const) : ("Confirmed" as const)
    },
  }
  expect(discoverConcepts({ ...input, beliefs: [changing, right] }).seedsFound).toBe(1)
  expect(reads).toBe(1)
  const record = Object.defineProperty(row("a"), "validUntil", { enumerable: false, value: at })
  expect(() => discoverConcepts({ ...input, records: [record, row("b")] })).toThrow()
  const deleting = {
    ...row("a"),
    validUntil: at,
    get content() {
      Reflect.deleteProperty(this, "validUntil")
      return content
    },
  }
  expect(() => discoverConcepts({ ...input, records: [deleting, row("b")] })).toThrow()
})

test("validate hidden record boundaries before reading an accessor", () => {
  for (const inherit of [true, false]) {
    let reads = 0
    const expiry = { validUntil: at }
    const sample = {
      ...row("a"),
      get content() {
        reads++
        Reflect.deleteProperty(inherit ? expiry : this, "validUntil")
        return content
      },
    }
    if (inherit) Object.setPrototypeOf(sample, expiry)
    else Object.defineProperty(sample, "validUntil", { value: at, configurable: true })
    expect(() => discoverConcepts({ ...input, records: [sample, row("b")] })).toThrow()
    expect(reads).toBe(0)
  }
})

test("consensus getters cannot replace the seed's evidence or labels", () => {
  const ids = ["a"]
  const tags = ["orchard"]
  const observed = {
    ...seed("north", ids, tags),
    get confidence() {
      ids[0] = "b"
      tags[0] = "unrelated"
      return 1
    },
  }
  expect(discoverConcepts({ ...input, beliefs: [observed, right] })).toStrictEqual(
    discoverConcepts(input),
  )
})

test("a content getter cannot modify the tag constraint of a record already supplied", () => {
  const tags = ["foreign"]
  const record = {
    ...row("a", tags),
    get content() {
      tags[0] = "orchard"
      return content
    },
  }
  expect(discoverConcepts({ ...input, records: [record, row("b")] }).candidates).toStrictEqual([])
})
