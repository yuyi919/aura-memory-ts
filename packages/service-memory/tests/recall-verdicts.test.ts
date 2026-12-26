import { Clock, Effect, Layer, Option } from "effect"
import { expect, test } from "vite-plus/test"
import {
  Algorithm,
  DefaultNoopLlmLayer,
  Storage,
  makeMultiSignalAlgorithm,
  makeTemporalMemory,
  recall,
  recallAsOf,
  recallProvenanceRanked,
  memoryActivity,
  previewCognitiveRerank,
  resolveBelief,
  type WinnerVerdict,
  type RerankEvidence,
  type MemoryRecord,
  type BeliefResolution,
} from "../src/index.ts"
import { clockAt } from "./clock.ts"
import { f32Hex, readF32 } from "./float-fixture.ts"
import { signalSources } from "./rerank-evidence.ts"
import admissionIssues from "../../../fixtures/golden/phase-4/admission-verdicts.json" with { type: "json" }

const verdictScope = { namespace: "lab", at: 500 }
function verdictGroup(
  ids: readonly string[],
  opposingIds: readonly string[] = [],
  beliefId = "belief-a",
) {
  return resolveBelief({
    group: {
      ...verdictScope,
      beliefId,
      evidence: ids.map((id) => ({
        id,
        namespace: verdictScope.namespace,
        createdAt: 1,
        confidence: opposingIds.includes(id) ? 0.2 : 0.9,
        supportMass: 1,
        conflictMass: 0,
      })),
    },
    opposingIds,
    previous: null,
    contradictions: [],
  })
}
function outcomeFor(b: BeliefResolution, kind: string): WinnerVerdict {
  const { namespace, beliefId, winnerId } = b
  if (!winnerId || (kind !== "Refuted" && kind !== "EvidenceDebt" && kind !== "Confirmed"))
    throw new Error("Invalid winner verdict")
  return { namespace, beliefId, winnerId, worldVerdict: kind }
}
for (const { issue, name, input, expected } of admissionIssues.cases) {
  test(issue + " " + name, async () => {
    const { namespace, at } = verdictScope
    const hits = input.hits.map(({ id, content, tags, score }) => ({
      record: { namespace, id, content, tags },
      score: readF32(score),
    }))
    const records = hits.map((h) => h.record)
    const opposed = input.role === "winner"
    const group = opposed ? verdictGroup(["a", "other-a"], ["other-a"]) : verdictGroup(["a"])
    expect(group.state).toBe(opposed ? "resolved" : "singleton")
    const verdict = outcomeFor(group, input.world)
    const rerank = { ...verdictScope, records, beliefs: [group], verdicts: [verdict] }
    const raw = expected.reranked.find((row) => row.id === "a")
    expect(expected.states).toStrictEqual([
      opposed ? "Resolved" : "Singleton",
      input.world,
      name.startsWith("marked") ? "Refuted" : "Candidate",
    ])
    expect(expected.winnerActivations).toBe(1)
    expect(expected.removed).toBe(Number(opposed))
    expect(expected.hits[0]?.id).toBe("a")
    expect(raw?.score).toBe(f32Hex(Math.fround(expected.applied ? (opposed ? 1.05 : 1.02) : 1)))
    const preview = previewCognitiveRerank(rerank, hits, input.topK)
    expect(preview.hits).toHaveLength(hits.length)
    expect(preview.reports[0]?.wasApplied).toBe(expected.applied)
    expect(preview.hits.find((h) => h.record.id === "a")?.score).toBe(1)
    if (verdict.worldVerdict !== "Refuted")
      expect(
        previewCognitiveRerank({ ...verdictScope, records, beliefs: [group] }, hits, input.topK),
      ).toStrictEqual(preview)
    await Effect.runPromise(
      Effect.gen(function* () {
        const store = yield* Storage
        for (const row of records) yield* store.save(row)
        const query = { namespace, query: "lunar", limit: input.topK }
        const past = yield* recallAsOf({ ...query, at })
        expect(past.some((h) => h.record.id === "a")).toBe(true)
        const current = yield* recall({ ...query, at })
        const effective = yield* recallProvenanceRanked(query)
        for (const page of [current, effective]) {
          expect(page.some((h) => h.record.id === "a" || h.record.id === "other-a")).toBe(false)
          expect(page.length > 0).toBe(expected.applied)
        }
        expect(Option.getOrThrow(yield* memoryActivity(namespace, "a")).activationCount).toBe(0)
      }).pipe(
        Effect.provide(makeTemporalMemory({ rerank }).pipe(Layer.provide(DefaultNoopLlmLayer))),
        Effect.provideService(Clock.Clock, clockAt(at * 1000)),
      ),
    )
  })
}
function verdictRows() {
  return ["a", "b", "c", "d", "e", "f"].map((id) => ({
    id,
    namespace: verdictScope.namespace,
    content: "lunar orbit " + id,
  }))
}

test("Verdicts require every and only the current winners, own data, one namespace and no stale IDs", () => {
  const records = verdictRows()
  const a = verdictGroup(["a", "b"], ["b"]),
    d = verdictGroup(["d"], [], "second")
  const av = outcomeFor(a, "Refuted"),
    dv = outcomeFor(d, "Confirmed")
  const valid = { ...verdictScope, records, beliefs: [a, d], verdicts: [av, dv] }
  for (const item of [
    { ...verdictScope, records, verdicts: [av] },
    { ...valid, beliefs: [] },
    { ...valid, verdicts: [av] },
    { ...valid, verdicts: [av, av, dv] },
    { ...valid, verdicts: [av, { ...dv, winnerId: "old" }] },
    { ...valid, verdicts: [{ ...av, namespace: "other" }, dv] },
    { ...valid, verdicts: [av, dv, { ...av, beliefId: "unrelated" }] },
  ])
    expect(() => makeMultiSignalAlgorithm({ rerank: item })).toThrow()
  let calls = 0
  const getter = Object.defineProperty({ ...av }, "worldVerdict", {
    get() {
      calls++
      return "Confirmed"
    },
  })
  expect(() => makeMultiSignalAlgorithm({ rerank: { ...valid, verdicts: [getter, dv] } })).toThrow()
  expect(calls).toBe(0)
  const result = previewCognitiveRerank(
    valid,
    records.map((record) => ({ record, score: 1 })),
    5,
  )
  expect(result.hits.find((h) => h.record.id === "d")?.score).toBe(Math.fround(1.02))
})

test("One refuted winner prototype outside the page excludes its entire side even when scoring skips", async () => {
  const b = verdictGroup(["a", "b", "c"], ["c"])
  const records: MemoryRecord[] = verdictRows().map((r) =>
    r.id === "b" ? { ...r, content: "✦", tags: ["consequence-refute"] } : r,
  )
  const rerank = { ...verdictScope, records, beliefs: [b], verdicts: [outcomeFor(b, "Confirmed")] }
  const hits = records.filter((r) => r.id !== "b").map((record) => ({ record, score: 1 }))
  expect(previewCognitiveRerank(rerank, hits, 5).hits.find((h) => h.record.id === "a")?.score).toBe(
    1,
  )
  await Effect.runPromise(
    Effect.gen(function* () {
      const algorithm = yield* Algorithm
      for (const limit of [3, 21]) {
        const current = yield* algorithm.rank(records, { ...verdictScope, query: "lunar", limit })
        expect(current.map((h) => h.record.id).sort()).toStrictEqual(["d", "e", "f"])
      }
    }).pipe(Effect.provide(makeMultiSignalAlgorithm({ rerank }))),
  )
})

test("Refuted belief identity or supporting record alone blocks cross-layer positive evidence", () => {
  const records = verdictRows()
  const hits = records.map((record) => ({ record, score: 1 }))
  const winner = verdictGroup(["a", "b"], ["b"])
  const rerank: RerankEvidence = {
    ...verdictScope,
    records,
    beliefs: [winner],
    verdicts: [outcomeFor(winner, "Refuted")],
  }
  const { conceptRow, signalPattern, signalHint } = signalSources(verdictScope)
  const preview = (part: Partial<RerankEvidence>) =>
    previewCognitiveRerank({ ...rerank, ...part }, hits, 3)
  for (const concept of [
    conceptRow("x", 0.8, ["a", "c"]),
    { ...conceptRow("x", 0.8, ["c", "d"]), beliefIds: [winner.beliefId] },
  ])
    expect(() => preview({ concepts: [concept] })).toThrow()
  for (const pattern of [
    signalPattern("x", 0.8, ["a", "c"], ["d", "e"]),
    { ...signalPattern("x", 0.8, ["c", "f"], ["d", "e"]), effectBeliefId: winner.beliefId },
  ]) {
    const result = preview({ causal: { mode: "StrictRepeatedWindows", patterns: [pattern] } })
    expect(result.reports[1]?.skipReason).toBe("no causal coverage")
  }
  for (const hint of [
    signalHint("x", "Prefer", ["c"], ["a", "c"]),
    { ...signalHint("x", "Recommend", ["c"], ["c"]), triggerBeliefIds: [winner.beliefId] },
  ]) {
    expect(() => preview({ hints: [hint] })).toThrow()
    const result = preview({ hints: [{ ...hint, actionKind: "Avoid" }] })
    expect(result.hits.find((h) => h.record.id === "c")?.score).toBe(Math.fround(0.99))
  }
})

test("A positive hint cannot reuse a refuted causal ID through otherwise clean evidence", () => {
  const records = verdictRows()
  const hits = records.map((record) => ({ record, score: 1 }))
  const winner = verdictGroup(["a"])
  const base = {
    ...verdictScope,
    records,
    beliefs: [winner],
    verdicts: [outcomeFor(winner, "Refuted")],
  }
  const { signalPattern, signalHint } = signalSources(verdictScope)
  const hint = signalHint("x", "Prefer", ["c", "f"], ["c", "d", "e", "f"])
  const positive = { ...base, hints: [hint] }
  const score = (snapshot: RerankEvidence) =>
    previewCognitiveRerank(snapshot, hits, 3).hits.find((h) => h.record.id === "c")?.score
  expect(score(positive)).toBe(Math.fround(1.02))
  for (const pattern of [
    { ...signalPattern("c-x", 0.8, ["c", "f"], ["d", "e"]), effectBeliefId: winner.beliefId },
    signalPattern("c-x", 0.8, ["a", "f"], ["d", "e"]),
  ]) {
    const snapshot: RerankEvidence = {
      ...positive,
      causal: { mode: "StrictRepeatedWindows", patterns: [pattern] },
    }
    for (const actionKind of ["Prefer", "Recommend"] as const) {
      const stale = { ...snapshot, hints: [{ ...hint, actionKind }] }
      expect(() => score(stale)).toThrow()
      expect(() => makeMultiSignalAlgorithm({ rerank: stale })).toThrow()
    }
    expect(score({ ...snapshot, hints: [{ ...hint, actionKind: "Avoid" }] })).toBe(
      Math.fround(0.99),
    )
    expect(score({ ...snapshot, hints: [{ ...hint, triggerCausalIds: ["c-other"] }] })).toBe(
      Math.fround(1.02),
    )
  }
})
