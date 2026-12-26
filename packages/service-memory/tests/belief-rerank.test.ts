import { expect, test } from "vite-plus/test"
import {
  previewCognitiveRerank,
  resolveBelief,
  type MemoryRecord,
  type BeliefResolution,
} from "../src/index.ts"
import { readF32, f32Hex } from "./float-fixture.ts"
import rankOracle from "../../../fixtures/golden/phase-4/belief-rerank.json" with { type: "json" }
function beliefPage(rows: readonly { id: string; content: string; score: string; role: string }[]) {
  const namespace = "observatory"
  const at = 500
  const records: MemoryRecord[] = []
  const beliefs: BeliefResolution[] = []
  const hits = rows.map(({ id, content, score, role }) => {
    const record = { namespace, id, content }
    records.push(record)
    if (role !== "none") {
      const beliefId = "belief-" + id
      const other = "other-" + id
      const evidenceRow = (key: string, confidence: number) => ({
        id: key,
        namespace,
        confidence,
        createdAt: 1,
        supportMass: 1,
        conflictMass: 0,
      })
      const evidence = [evidenceRow(id, role === "loser" ? 0.2 : 0.9)]
      const contradictions = []
      if (role !== "singleton") {
        records.push({ namespace, id: other, content: "Competing observation" })
        evidence.push(evidenceRow(other, role === "winner" ? 0.2 : 0.9))
        contradictions.push({ left: id, right: other })
      }
      const result = resolveBelief({
        group: { namespace, beliefId, at, evidence },
        contradictions,
        previous: null,
        opposingIds: [],
      })
      const winner = result.hypotheses.find((h) => h.id === result.winnerId)
      const actual =
        result.state === "resolved"
          ? winner?.prototypeRecordIds.includes(id)
            ? "winner"
            : "loser"
          : result.state
      if (actual !== role) throw new Error("Different role on " + id + " " + actual + " vs " + role)
      beliefs.push(result)
    }
    return { record, score: readF32(score) }
  })
  return { hits, evidence: { namespace, at, records, beliefs } }
}
for (const { name, input, expected } of rankOracle.cases) {
  test("Rust belief rerank " + name, () => {
    const { hits, evidence } = beliefPage(input.hits)
    const result = previewCognitiveRerank(evidence, hits, input.topK)
    expect(result.reports).toHaveLength(1)
    const report = result.reports[0]
    if (!report) throw new Error("Missing belief report")
    const { layer, averageMultiplier, coverage, topKOverlap, ...rest } = report
    expect(layer).toBe("belief")
    expect({
      hits: result.hits.map(({ record, score }) => ({ id: record.id, score: f32Hex(score) })),
      report: {
        ...rest,
        averageMultiplier: f32Hex(averageMultiplier),
        coverage: f32Hex(coverage),
        topKOverlap: f32Hex(topKOverlap),
      },
    }).toStrictEqual(expected)
    const shuffled = {
      ...evidence,
      records: [...evidence.records].reverse(),
      beliefs: [...evidence.beliefs].reverse(),
    }
    expect(previewCognitiveRerank(shuffled, hits, input.topK)).toStrictEqual(result)
  })
}

for (const { issue, name, input, expected } of rankOracle.diagnostics) {
  test(issue + " preserve every adjusted score while enforcing ±2 " + name, () => {
    const { hits, evidence } = beliefPage(input.hits)
    const { maxUpShift, maxDownShift } = expected.report
    expect(Math.max(maxUpShift, maxDownShift) > 2).toBe(true)
    const result = previewCognitiveRerank(evidence, hits, input.topK)
    const report = result.reports[0]
    if (!report) throw new Error("Missing correction report")
    const raw = new Map(expected.hits.map((row) => [row.id, row.score]))
    const positions = new Map(hits.map(({ record }, i) => [record.id, i]))
    const top = Math.min(input.topK, hits.length)
    const shifts = result.hits.map(({ record, score }, i) => {
      expect(f32Hex(score)).toBe(raw.get(record.id))
      const origin = positions.get(record.id)
      if (origin === undefined || !raw.delete(record.id))
        throw new Error("Missing or duplicate result")
      expect(Math.abs(i - origin) <= 2).toBe(true)
      return origin - i
    })
    expect(raw.size).toBe(0)
    expect(report.maxUpShift).toBe(Math.max(0, ...shifts))
    expect(report.maxDownShift).toBe(Math.max(0, ...shifts.map((v) => -v)))
    expect(report.recordsMoved).toBe(shifts.filter((d) => d !== 0).length)
    expect(f32Hex(report.coverage)).toBe(expected.report.coverage)
    expect(f32Hex(report.averageMultiplier)).toBe(expected.report.averageMultiplier)
    expect(report.topKOverlap).toBe(
      Math.fround(shifts.slice(0, top).filter((d, i) => d + i < top).length / top),
    )
  })
}
function closeBeliefs(n = 6) {
  return beliefPage(
    Array.from({ length: n }, (_, i) => ({
      id: "r" + i,
      content: "memory" + i,
      score: f32Hex(Math.fround(1 - i * 0.001)),
      role: i < n / 2 ? "loser" : "winner",
    })),
  )
}

test("The bounded page cannot oscillate when the best results all start at the back", () => {
  const { hits, evidence } = closeBeliefs()
  const page = previewCognitiveRerank(evidence, hits, 2)
  expect(page.hits.map((row) => row.record.id)).toStrictEqual(["r0", "r3", "r4", "r1", "r2", "r5"])
  expect(page.reports[0]?.maxUpShift).toBe(2)
  expect(page.reports[0]?.maxDownShift).toBe(2)
  expect(page.reports[0]?.topKOverlap).toBe(0.5)
  expect(hits.map((row) => row.record.id)).toStrictEqual(["r0", "r1", "r2", "r3", "r4", "r5"])
  expect(page.hits[0]?.score).toBe(Math.fround(0.95))
})

test("Review requires the right domain, version, time and unique ownership", () => {
  const { hits, evidence } = closeBeliefs()
  const first = hits[0],
    belief = evidence.beliefs[0]
  if (!first || !belief) throw new Error("Missing rerank scope")
  for (const patch of [
    { namespace: "other" },
    { at: 501 },
    { at: NaN },
    { records: evidence.records.slice(1) },
    { records: [...evidence.records, first.record] },
    { beliefs: [...evidence.beliefs, belief] },
    { beliefs: [{ ...belief, namespace: "other" }] },
    { beliefs: [{ ...belief, score: NaN }] },
    { beliefs: [{ ...belief, stability: Infinity }] },
    { beliefs: [{ ...belief, winnerId: null }] },
    { beliefs: [{ ...belief, hypotheses: belief.hypotheses.map((h) => ({ ...h, id: "alien" })) }] },
  ]) {
    expect(() => previewCognitiveRerank({ ...evidence, ...patch }, hits, 5)).toThrow()
  }
  for (const patch of [
    { namespace: "other" },
    { id: "else" },
    { content: "overwritten" },
    { validFrom: 501 },
    { validUntil: 500 },
    { pinned: true },
    { tags: ["extra"] },
  ]) {
    const changed = { ...first, record: { ...first.record, ...patch } }
    expect(() => previewCognitiveRerank(evidence, [changed, ...hits.slice(1)], 5)).toThrow()
  }
  expect(() => previewCognitiveRerank(evidence, [first, first], 2)).toThrow()
  const borrowed = closeBeliefs(4)
  expect(() =>
    previewCognitiveRerank(
      { ...evidence, beliefs: [...evidence.beliefs, ...borrowed.evidence.beliefs] },
      hits,
      20,
    ),
  ).toThrow()
})

test("Invalid ranking scores, limits, incomplete arrays, and accessors fail before ranking", () => {
  const { hits, evidence } = closeBeliefs()
  for (const limit of [-1, 0, 0.25, 101, NaN, Infinity])
    expect(() => previewCognitiveRerank(evidence, hits, limit)).toThrow()
  for (const score of [
    -1,
    -Number.MIN_VALUE,
    NaN,
    Infinity,
    Number.MAX_VALUE,
    readF32("7f7fffff"),
  ]) {
    expect(() =>
      previewCognitiveRerank(
        evidence,
        hits.map((row) => ({ ...row, score })),
        6,
      ),
    ).toThrow()
  }
  let reads = 0
  const first = hits[0]
  if (!first) throw new Error("Missing test hit")
  const accessor = Object.defineProperty({ ...first }, "score", {
    get() {
      reads++
      return 1
    },
  })
  expect(() => previewCognitiveRerank(evidence, [accessor], 4)).toThrow()
  expect(reads).toBe(0)
  const sparse = hits.slice()
  Reflect.deleteProperty(sparse, 0)
  expect(() => previewCognitiveRerank(evidence, sparse, 4)).toThrow()
})

test("Explicit off preserves precise scores and page order, with no mutable aliases", () => {
  const { hits, evidence } = closeBeliefs()
  const records = evidence.records.map((row) => ({
    ...row,
    tags: ["private"],
    validFrom: 500,
    validUntil: 501,
  }))
  const input = hits.map((row, i) => ({
    ...row,
    record: { ...row.record, tags: ["private"], validFrom: 500, validUntil: 501 },
    score: i / 7,
  }))
  const snapshot = { namespace: evidence.namespace, at: evidence.at, records }
  const off = previewCognitiveRerank(snapshot, input, 20)
  expect(off.hits).toStrictEqual(input)
  expect(off.reports).toStrictEqual([])
  const skipped = previewCognitiveRerank({ ...snapshot, beliefs: [] }, input, 20)
  expect(skipped.hits).toStrictEqual(input)
  expect(skipped.reports[0]?.skipReason).toBe("no belief coverage")
  input[0]?.record.tags.push("change")
  expect(off.hits[0]?.record.tags).toStrictEqual(["private"])
  for (const item of [
    off,
    off.hits,
    off.hits[0],
    off.hits[0]?.record,
    off.hits[0]?.record.tags,
    skipped.reports,
    skipped.reports[0],
  ])
    expect(Object.isFrozen(item)).toBe(true)
})

test("Separate, well-formed claims may not claim the same record twice", () => {
  const { evidence, hits } = closeBeliefs()
  const { namespace, at } = evidence
  const unrelated = resolveBelief({
    group: {
      namespace,
      at,
      beliefId: "extra",
      evidence: [
        { namespace, id: "r0", confidence: 0.5, supportMass: 1, conflictMass: 0, createdAt: 0 },
      ],
    },
    opposingIds: [],
    contradictions: [],
    previous: null,
  })
  expect(() =>
    previewCognitiveRerank({ ...evidence, beliefs: [unrelated, ...evidence.beliefs] }, hits, 4),
  ).toThrow()
  const hidden = evidence.records.map((row) =>
    row.id === "other-r0" ? { ...row, validUntil: at } : row,
  )
  expect(() => previewCognitiveRerank({ ...evidence, records: hidden }, hits, 4)).toThrow()
})

test("Every member of a shared resolved hypothesis gets the factor of its side", () => {
  const namespace = "teams",
    at = 15
  const ids = ["a", "b", "c", "d", "e"]
  const records = ids.map((id) => ({ namespace, id, content: "evidence " + id }))
  const hits = records.map((record) => ({ record, score: 1 }))
  const belief = resolveBelief({
    group: {
      namespace,
      at,
      beliefId: "shared",
      evidence: ids.map((id, i) => ({
        id,
        namespace,
        confidence: i < 2 ? 0.99 : 0.1,
        createdAt: 0,
        supportMass: 1,
        conflictMass: 0,
      })),
    },
    previous: null,
    opposingIds: [],
    contradictions: [
      { left: "a", right: "c" },
      { left: "a", right: "d" },
      { left: "b", right: "c" },
      { left: "b", right: "e" },
    ],
  })
  expect(belief.state).toBe("resolved")
  expect(belief.hypotheses.find((h) => h.id === belief.winnerId)?.prototypeRecordIds).toStrictEqual(
    ["a", "b"],
  )
  const page = previewCognitiveRerank({ namespace, at, records, beliefs: [belief] }, hits, 3)
  const byId = new Map(page.hits.map(({ record, score }) => [record.id, score]))
  expect(ids.map((id) => byId.get(id))).toStrictEqual(
    [1.05, 1.05, 0.95, 0.95, 0.95].map(Math.fround),
  )
  expect(page.reports[0]?.coverage).toBe(1)
})
