import { expect, test } from "vite-plus/test"
import refused from "../../../fixtures/golden/phase-4/policy-verdict-issues.json" with { type: "json" }
import {
  CausalHistory,
  type PolicyInput,
  type WinnerVerdict,
  discoverConcepts,
  resolveBelief,
} from "../src/index.ts"
import { f32Hex } from "./float-fixture.ts"
import { prepareVerdict } from "./verdict-input.ts"
import { presentation, policyLedger } from "./policy-scenario.ts"

for (const { input, expected, name, issue } of refused.cases) {
  test("policy evidence keeps observations without affirming refuted claims " + name, () => {
    const { snapshot, history, discovery, priors } = prepareVerdict(input)
    const pattern = discovery.patterns[0]
    if (!pattern) throw new Error("Missing causal observation")
    expect(f32Hex(pattern.score.evidence.strength)).toBe(expected.strength)
    expect(pattern.score.evidence.signals).toStrictEqual({
      positive: expected.positive,
      negative: expected.negative,
    })
    const report = history.policyHints(snapshot)
    const shown = history.surfacePolicyHints(snapshot)
    const review = history.previewLayerFeedback(snapshot, priors)
    if (name.endsWith("risk")) {
      expect([expected.actionKind, expected.dampened]).toStrictEqual(["VerifyFirst", 2])
      expect(report.hints[0]?.actionKind).toBe("VerifyFirst")
      expect(shown[0]?.actionKind).toBe("verify")
      expect(review.beliefsDampened).toBe(2)
      expect(review.entries.map((e) => e.sourceKind)).toStrictEqual(["policy", "policy"])
    } else {
      expect([
        expected.actionKind,
        expected.state,
        expected.policyStrength,
        expected.boosted,
      ]).toStrictEqual(["Recommend", "Stable", "3f5afe6a", 2])
      expect([expected.causeConfidence, expected.effectConfidence]).toStrictEqual([
        "3f62d5d4",
        "3f62d5d4",
      ])
      if (name === "baseline") {
        expect(report.hints[0]?.actionKind).toBe("Recommend")
        expect(f32Hex(report.averageStrength)).toBe(expected.policyStrength)
        expect(review.beliefsBoosted).toBe(2)
        expect(review.beliefs.map((b) => f32Hex(b.confidence))).toStrictEqual([
          expected.causeConfidence,
          expected.effectConfidence,
        ])
      } else {
        expect(report.hints).toStrictEqual([])
        expect(shown).toStrictEqual([])
        expect(review.entries).toStrictEqual([])
        expect(review.beliefs.map((b) => b.confidence)).toStrictEqual(
          snapshot.beliefs.map((b) => b.confidence),
        )
        if (issue === "UP-110") {
          const { verdicts: _, ...noVerdict } = snapshot
          expect(history.policyHints(noVerdict).hints).toStrictEqual([])
          expect(history.previewLayerFeedback(noVerdict, priors).entries).toStrictEqual([])
        }
      }
    }
    expect(history.active()[0]?.id).toBe(pattern.id)
    expect(history.invalidations()).toStrictEqual([])
    expect(history.policyRetractions()).toStrictEqual([])
  })
}

function decisions(input: PolicyInput): WinnerVerdict[] {
  return input.beliefs.map(({ namespace, beliefId, winnerId }) => {
    if (!winnerId) throw new Error("Missing winner")
    return { namespace, beliefId, winnerId, worldVerdict: "Confirmed" }
  })
}

test("one veto cannot spill into another policy and corrections survive subsequent confirmation", () => {
  const base = presentation(2, "distinct")
  const history = policyLedger(base)
  const verdicts = decisions(base)
  const clear = { ...base, verdicts }
  const original = history.policyHints(clear)
  expect(original.stable).toBe(2)
  const target = original.hints.find((h) => h.triggerBeliefIds.includes("C00"))
  if (!target) throw new Error("missing target")
  const changed = {
    ...base,
    verdicts: verdicts.map((v) =>
      v.beliefId === "C00" ? { ...v, worldVerdict: "Refuted" as const } : v,
    ),
  }
  expect(history.policyHints(changed).hints).toStrictEqual(
    original.hints.filter((h) => h.id !== target.id),
  )
  expect(history.surfacePolicyHints(changed)).toHaveLength(1)
  const prior = verdicts.map(({ namespace, beliefId }) => ({
    namespace,
    beliefId,
    volatility: 0.4,
  }))
  const review = history.previewLayerFeedback(changed, prior)
  expect(review.entries.every((e) => !target.triggerBeliefIds.includes(e.beliefId))).toBe(true)
  expect(review.beliefsTouched).toBe(2)
  expect(history.retractPolicyHint(clear, target)).toBe(true)
  expect(history.policyHints(changed).stable).toBe(1)
  expect(history.policyHints(clear).stable).toBe(1)
  expect(history.policyRetractions()).toHaveLength(1)
})

test("refutation follows every winner member, even one outside the contributing edges", () => {
  const record = refused.cases[0]?.input
  if (!record) throw new Error()
  const member = record.records[0]
  if (!member) throw new Error()
  const { snapshot, priors } = prepareVerdict({
    ...record,
    records: [...record.records, { ...member, id: "a-extra" }],
  })
  const current = {
    ...snapshot,
    window: {
      ...snapshot.window,
      records: snapshot.window.records.map((r) =>
        r.id === "a-extra" ? { ...r, tags: [...r.tags, "consequence-refute"] } : r,
      ),
    },
  }
  const history = policyLedger(current)
  expect(history.policyHints(current).hints).toStrictEqual([])
  expect(history.previewLayerFeedback(current, priors).entries).toStrictEqual([])
})

test("verdict applies to present winners only, with no implicit support for a forged concept", () => {
  const base = presentation(1, "single")
  const records = base.window.records.map((r) => ({
    ...r,
    content: "Release the service today",
    tags: ["ops"],
  }))
  const beliefs = base.beliefs.map(({ namespace, beliefId, at, hypotheses, winnerId }) => {
    if (!winnerId) throw new Error("Missing winner")
    const evidence = hypotheses
      .flatMap((h) => h.prototypeRecordIds)
      .map((id) => ({
        id,
        namespace,
        createdAt: records.find((r) => r.id === id)?.createdAt ?? 0,
        confidence: 1,
        supportMass: 3,
        conflictMass: 0,
      }))
    return resolveBelief({
      group: { namespace, beliefId, at, evidence },
      contradictions: [],
      opposingIds: [],
      previous: { namespace, beliefId, winnerId, stability: 2 },
    })
  })
  const { namespace } = base.window
  const concepts = discoverConcepts({
    namespace,
    at: base.at,
    records: records.map(({ id, content, tags }) => ({ namespace, id, content, tags })),
    beliefs: beliefs.map((b) => ({
      beliefId: b.beliefId,
      namespace,
      tags: ["ops"],
      semanticType: "event",
      state: b.state,
      worldVerdict: "Confirmed",
      confidence: b.confidence,
      supportMass: b.supportMass,
      stability: b.stability,
      recordIds: b.hypotheses.flatMap((h) => h.prototypeRecordIds),
    })),
  }).candidates
  expect(concepts[0]?.state).toBe("stable")
  const input = { ...base, window: { ...base.window, records }, concepts, beliefs }
  const history = policyLedger(input)
  const verdicts = decisions(input)
  expect(history.policyHints({ ...input, verdicts }).hints[0]?.triggerConceptIds).toStrictEqual([
    concepts[0]?.id,
  ])
  for (const worldVerdict of ["EvidenceDebt", "Refuted"] as const) {
    expect(() =>
      history.policyHints({ ...input, verdicts: verdicts.map((v) => ({ ...v, worldVerdict })) }),
    ).toThrow()
  }
})

test("verdict lists require complete, immutable-in-read own data and the right target", () => {
  const base = presentation(1, "single")
  const history = policyLedger(base)
  const [a, b] = decisions(base)
  if (!a || !b) throw new Error()
  const prior = decisions(base).map(({ namespace, beliefId }) => ({
    namespace,
    beliefId,
    volatility: 0.25,
  }))
  const valid = { ...base, verdicts: [a, b] }
  const [target] = history.policyHints(valid).hints
  if (!target) throw new Error("missing policy")
  expect(history.previewLayerFeedback(valid, prior).beliefsTouched).toBe(2)
  let reads = 0
  const accessor = {
    ...a,
    get worldVerdict() {
      reads++
      return a.worldVerdict
    },
  }
  for (const verdicts of [
    undefined,
    null,
    [],
    [a],
    [a, a, b],
    [{ ...a, namespace: "x" }, b],
    [{ ...a, winnerId: "old" }, b],
    [{ ...a, beliefId: "unknown" }, b],
    [accessor, b],
    [{ ...a, worldVerdict: "unknown" }, b],
    [Object.create(a), b],
  ]) {
    const bad = { ...base, verdicts } as PolicyInput
    expect(() => history.policyHints(bad)).toThrow()
    expect(() => history.surfacePolicyHints(bad)).toThrow()
    expect(() => history.previewLayerFeedback(bad, prior)).toThrow()
    expect(() => history.retractPolicyHint(bad, target)).toThrow()
    expect(history.policyRetractions()).toStrictEqual([])
  }
  const inherited = { ...base }
  Object.setPrototypeOf(inherited, { verdicts: [a, b] })
  expect(() => history.policyHints(inherited)).toThrow()
  expect(() =>
    history.policyHints({
      ...base,
      get verdicts() {
        reads++
        return [a, b]
      },
    }),
  ).toThrow()
  expect(reads).toBe(0)
  const first = { ...a, worldVerdict: "Refuted" as const }
  const guarded = {
    ...base,
    verdicts: [first, b],
    get at() {
      Reflect.set(first, "worldVerdict", "Confirmed")
      return base.at
    },
  }
  expect(history.policyHints(guarded).hints).toStrictEqual([])
})

test("trusted explicit evidence checks a refuted record even without a cause belief", () => {
  const base = presentation(1, "single")
  const history = new CausalHistory(base.window.namespace)
  const snapshot = { ...base, beliefs: base.beliefs.filter((b) => b.beliefId === "E00") }
  history.discover(snapshot.window, snapshot.beliefs, "ExplicitTrusted")
  expect(history.policyHints(snapshot).stable).toBe(1)
  const window = {
    ...base.window,
    records: base.window.records.map((r) =>
      r.id === "c00" ? { ...r, tags: ["consequence-refute"] } : r,
    ),
  }
  history.discover(window, snapshot.beliefs, "ExplicitTrusted")
  const guarded = { ...snapshot, window }
  expect(history.policyHints(guarded).hints).toStrictEqual([])
  expect(
    history.previewLayerFeedback(guarded, [{ namespace: "one", beliefId: "E00", volatility: 0 }])
      .entries,
  ).toStrictEqual([])
})

test("rejected causal evidence keeps its negative pressure after a verdict", () => {
  const base = presentation(1, "single")
  const input = {
    ...base,
    window: { ...base.window, links: base.window.links.slice(0, 1) },
    verdicts: decisions(base).map((v) => ({ ...v, worldVerdict: "Refuted" as const })),
  }
  const history = policyLedger(input)
  const prior = input.verdicts.map(({ namespace, beliefId }) => ({
    namespace,
    beliefId,
    volatility: 0,
  }))
  const result = history.previewLayerFeedback(input, prior)
  expect(result.beliefsDampened).toBe(2)
  expect(result.entries.every((e) => e.sourceKind === "causal" && e.deltaApplied < 0)).toBe(true)
  const [target] = history.active()
  if (!target) throw new Error("missing pattern")
  expect(history.invalidate(target, input.at)).toBe(true)
  expect(history.previewLayerFeedback(input, prior).entries).toStrictEqual([])
})

test("an unavailable positive cannot silence independent advice to avoid the same action", () => {
  const positive = presentation(1, "single")
  const extra = presentation(1, "single", "negative", "risk-")
  const effects = extra.window.records.filter((r) => r.id.startsWith("risk-e"))
  const all = {
    ...positive,
    window: {
      ...positive.window,
      records: [...positive.window.records, ...effects],
      links: [
        ...positive.window.links,
        ...extra.window.links.map((r) => ({ ...r, causedById: "c00" })),
      ],
    },
    origins: [
      ...positive.origins,
      ...extra.origins
        .filter((r) => r.id.startsWith("risk-e"))
        .map((r) => ({ ...r, confidence: 0.5 })),
    ],
    beliefs: [
      ...positive.beliefs,
      ...extra.beliefs
        .filter((b) => b.beliefId === "E00")
        .map((b) =>
          resolveBelief({
            group: {
              namespace: "one",
              beliefId: "risk-E",
              at: b.at,
              evidence: effects.map((r) => ({
                namespace: "one",
                id: r.id,
                createdAt: r.createdAt,
                confidence: 0.5,
                supportMass: 0,
                conflictMass: 0,
              })),
            },
            contradictions: [],
            opposingIds: [],
            previous: null,
          }),
        ),
    ],
  }
  const before = new CausalHistory("one")
  before.discover(all.window, all.beliefs, "ExplicitTrusted")
  const baseline = before.policyHints(all)
  expect(baseline.hints.map((h) => [h.actionKind, h.state])).toStrictEqual([
    ["Avoid", "Suppressed"],
    ["Prefer", "Stable"],
  ])
  const verdicts = decisions(all).map((v) =>
    v.beliefId === "E00" ? { ...v, worldVerdict: "Refuted" as const } : v,
  )
  const report = before.policyHints({ ...all, verdicts })
  expect(report.hints.map((h) => [h.actionKind, h.state])).toStrictEqual([["Avoid", "Stable"]])
  expect(before.surfacePolicyHints({ ...all, verdicts }).map((h) => h.actionKind)).toStrictEqual([
    "avoid",
  ])
  expect(before.active()).toHaveLength(2)
})
