import { expect, test } from "vite-plus/test"
import {
  scoreCausalPattern,
  type CausalRecord,
  type CausalSupport,
  type CausalScoreInput,
} from "../src/index.ts"

const event = (id: string, createdAt: number, tags: readonly string[] = []): CausalRecord => ({
  namespace: "lab",
  id,
  createdAt,
  tags,
  strength: 0.5,
  semanticType: "event",
  content: "OK",
})
const link = (causeId: string, effectId: string, explicit = true): CausalSupport => ({
  causeId,
  effectId,
  explicit,
})
const sample = (
  records: readonly CausalRecord[],
  edges: readonly CausalSupport[],
): CausalScoreInput => ({
  namespace: "lab",
  records,
  edges,
  competingSupport: 0,
  competingOutcomes: 0,
})

test("real edges, not unrelated pairs, determine temporal consistency", () => {
  const records = [event("a", 1), event("b", 2), event("c", 800001), event("d", 800002)]
  const forward = scoreCausalPattern(sample(records, [link("a", "b"), link("c", "d")]))
  expect(forward.temporalConsistency).toBe(1)
  const backward = scoreCausalPattern(sample(records, [link("b", "a"), link("d", "c")]))
  expect(backward.temporalConsistency).toBe(Math.fround(0.6))
  const natural = scoreCausalPattern(
    sample(records, [link("a", "b", false), link("c", "d", false)]),
  )
  expect(natural.temporalConsistency).toBe(1)
  expect(natural.evidence.temporalWindows).toBe(2)
})

test("an effect participates once in signals and stability even with multiple parents", () => {
  const target = { ...event("effect", 10, ["consequence-refute"]), metadataOutcome: "positive" }
  const result = scoreCausalPattern(
    sample([event("a", 0), event("b", 2), target], [link("a", "effect"), link("b", "effect")]),
  )
  expect(result.evidence.signals).toStrictEqual({ positive: 1, negative: 1 })
  expect(result.evidence.effectSignatures).toBe(1)
  expect(result.outcomeStability).toBe(0.5)
  expect(result.assessment.support).toBe(2)
  expect(result.assessment.kind).toBe(null)
})

test("a shared delimiter, a fallback key or Unicode folding cannot hide a different effect", () => {
  const a = event("a", 1)
  const b = event("b", 2)
  const c = event("c", 2)
  const compare = (b: CausalRecord, c: CausalRecord) =>
    scoreCausalPattern(sample([a, b, c], [link("a", "b"), link("a", "c")]))
  const unequal: readonly (readonly [CausalRecord, CausalRecord])[] = [
    [
      { ...b, tags: ["a|b"] },
      { ...c, tags: ["b", "a"] },
    ],
    [{ ...b, tags: ["event:ok"] }, c],
    [
      { ...b, semanticType: "event:ok", content: "two" },
      { ...c, content: "ok:two" },
    ],
    [
      { ...b, tags: ["Á"] },
      { ...c, tags: ["á"] },
    ],
    [{ ...b, semanticType: "EVENT" }, c],
  ]
  for (const [left, right] of unequal) {
    const result = compare(left, right)
    expect(result.evidence.effectSignatures).toBe(2)
    expect(result.assessment.state).toBe("Rejected")
  }
  expect(
    compare({ ...b, tags: ["B", "a", "b"] }, { ...c, tags: ["A", "b"] }).evidence.effectSignatures,
  ).toBe(1)
  expect(compare({ ...b, content: "ok" }, c).evidence.effectSignatures).toBe(1)
})

test("time edges require a positive gap at most seven days, bucketed by effect time", () => {
  const edge = link("a", "b", false)
  for (const t of [0, -1, 604800 + 2 ** -32]) {
    expect(() => scoreCausalPattern(sample([event("a", 1), event("b", 1 + t)], [edge]))).toThrow()
  }
  const records = [
    event("a", 0),
    event("b", 86400 - 2 ** -35),
    event("c", 86400),
    event("d", 604800),
  ]
  const scored = scoreCausalPattern(
    sample(records, [edge, link("a", "c", false), link("a", "d", false)]),
  )
  expect(scored.evidence.temporalWindows).toBe(3)
  expect(scored.evidence.temporalSupport).toBe(3)
  expect(scored.evidence.normalizedLift).toBe(Math.fround(0.8))
})

test("a trusted single link cannot bypass the strength penalty or manufacture direction", () => {
  const rows = sample([event("a", 1), event("b", 1)], [link("a", "b")])
  const trusted = scoreCausalPattern(rows, "ExplicitTrusted")
  expect(trusted.temporalConsistency).toBe(0)
  expect(trusted.evidence.strength).toBe(Math.fround(Math.fround(0.4) * Math.fround(0.3)))
  expect(trusted.assessment.state).toBe("Rejected")
  expect(trusted.assessment.kind).toBe(null)
})

test("a malformed group or two copies of the same directed edge cannot earn support", () => {
  const a = event("a", 0),
    b = event("b", 2),
    c = event("c", 3)
  const one = sample([a, b, c], [link("a", "b")])
  for (const records of [
    [a, b, a],
    [a],
    [a, { ...b, namespace: "other" }],
    [a, b, { ...c, createdAt: Number.NaN }],
    [a, b, { ...c, strength: 1.1 }],
    [a, b, { ...c, content: "\udc00" }],
    [a, b, { ...c, tags: ["\ud800"] }],
    [a, b, { ...c, metadataOutcome: "\udc00" }],
    [a, b, event("bad\0id", 0)],
    [a, b, event("too-far", Number.MAX_VALUE)],
  ]) {
    expect(() => scoreCausalPattern({ ...one, records })).toThrow()
  }
  for (const edges of [
    [],
    [link("a", "a")],
    [link("a", "b"), link("a", "b", false)],
    [link("a", "b"), link("b", "c")],
    [link("a", "b"), link("b", "a")],
    [link("unknown", "a")],
    [link("a", "unknown")],
  ]) {
    expect(() => scoreCausalPattern({ ...one, edges })).toThrow()
  }
  expect(() => scoreCausalPattern({ ...one, competingSupport: 1 })).toThrow()
  expect(() =>
    scoreCausalPattern({ ...one, competingSupport: 5000, competingOutcomes: 1 }),
  ).toThrow()
  expect(() => Reflect.apply(scoreCausalPattern, null, [one, "trust"])).toThrow()
  expect(() => Reflect.apply(scoreCausalPattern, null, [{ ...one, at: 3 }])).toThrow()
  expect(() =>
    Reflect.apply(scoreCausalPattern, null, [
      { ...one, records: [a, { ...b, metadataOutcome: undefined }] },
    ]),
  ).toThrow()
})

test("the edge limit is inclusive and rejects overflow before decoding individual edges", () => {
  const source = event("cause", 0)
  const targets = Array.from({ length: 5000 }, (_, i) => event("target" + i, 1))
  const edges = targets.map((target) => link(source.id, target.id))
  const group = sample([source, ...targets], edges)
  const result = scoreCausalPattern(group)
  expect(result.assessment.support).toBe(5000)
  expect(result.evidence.strength).toBe(1)
  let reads = 0
  const extra = {
    ...link("bad", "edge"),
    get explicit() {
      reads++
      return true
    },
  }
  expect(() => scoreCausalPattern({ ...group, edges: [extra, ...edges] })).toThrow()
  expect(reads).toBe(0)
})

test("typed inputs still require dense, own data lists and complete record snapshots", () => {
  const a = event("a", 1),
    b = event("b", 2)
  const group = sample([a, b], [link("a", "b")])
  const sparse: never[] = []
  sparse.length = 1
  for (const raw of [
    { edges: sparse },
    { records: sparse },
    { records: [a, { ...b, tags: sparse }] },
    {
      edges: Object.defineProperty([...group.edges], 0, {
        get() {
          return group.edges[0]
        },
      }),
    },
    { records: [a, Object.assign(Object.create({ metadataOutcome: "positive" }), b) as unknown] },
    { records: undefined },
    { edges: undefined },
  ]) {
    expect(() => Reflect.apply(scoreCausalPattern, null, [{ ...group, ...raw }])).toThrow()
  }
})
