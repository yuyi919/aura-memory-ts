import { expect, test } from "vite-plus/test"
import orderOracle from "../../../fixtures/golden/phase-4/feedback-order.json" with { type: "json" }
import { CausalHistory, resolveBelief, type PolicyInput } from "../src/index.ts"
import { applyLayerFeedback } from "../src/layer-feedback.ts"
import { f32Hex, readF32 } from "./float-fixture.ts"
import { presentation, policyLedger } from "./policy-scenario.ts"

function priors(snapshot: PolicyInput, volatility = 0.2) {
  return snapshot.beliefs.map(({ namespace, beliefId }) => ({ namespace, beliefId, volatility }))
}

test("UP-100 negative or zero feedback never promotes confidence below the floor", () => {
  for (const confidence of [0, 2 ** -149, 0.01, 0.049]) {
    const belief = {
      beliefId: "b",
      confidence: Math.fround(confidence),
      score: Math.fround(confidence),
      stability: 2,
      volatility: 0,
    }
    for (const policyStrength of [0, 1]) {
      const report = applyLayerFeedback(
        [belief],
        [
          {
            id: "p",
            triggerBeliefIds: ["b"],
            state: "Stable",
            actionKind: "Avoid",
            policyStrength,
          },
        ],
        [],
      )
      expect(report.beliefs[0]?.confidence).toBe(belief.confidence)
      expect(report.beliefs[0]?.score).toBe(belief.score)
      expect(report.beliefsBoosted).toBe(0)
      expect(report.beliefsDampened).toBe(0)
      expect(report.beliefsTouched).toBe(policyStrength)
    }
  }
})

test("UP-101 volatility-only relief leaves both directional counters alone", () => {
  const input = presentation(1, "single")
  const history = policyLedger(input)
  const before = structuredClone(input)
  const result = history.previewLayerFeedback(input, priors(input))
  expect(result.beliefsTouched).toBe(2)
  expect(result.beliefsBoosted).toBe(0)
  expect(result.beliefsDampened).toBe(0)
  expect(result.netConfidenceDelta).toBe(0)
  expect(result.netVolatilityDelta < 0).toBe(true)
  expect(result.entries.map((e) => [e.beliefId, e.sourceKind])).toStrictEqual([
    ["C00", "policy"],
    ["C00", "causal"],
    ["E00", "policy"],
    ["E00", "causal"],
  ])
  expect(
    result.beliefs.every((b) => b.confidence === 1 && b.volatility < 0.2 && b.stability === 1),
  ).toBe(true)
  expect(input).toStrictEqual(before)
  expect(history.previewLayerFeedback(input, priors(input))).toStrictEqual(result)
})

for (const { input, expected } of orderOracle.cases) {
  test("UP-102 stable source order follows Rust and both original orders stay visible", () => {
    const confidence = readF32(input.confidence)
    const belief = { beliefId: "b", confidence, score: confidence, volatility: 0.5, stability: 0 }
    const hints = input.order.map((id, i) => ({
      id,
      state: "Stable" as const,
      actionKind: i < 3 ? ("Prefer" as const) : ("Avoid" as const),
      triggerBeliefIds: ["b"],
      policyStrength: readF32(input.strengths[i] ?? ""),
    }))
    const result = applyLayerFeedback([belief], hints, [])
    const next = result.beliefs[0]
    if (!next) throw new Error("Missing update")
    expect(result.entries.map((e) => e.sourceId)).toStrictEqual(input.order)
    expect([f32Hex(next.confidence), f32Hex(result.netConfidenceDelta)]).toStrictEqual(expected)
    expect(orderOracle.observations[0]?.expected).toStrictEqual({
      orders: 120,
      results: [
        ["3db95810", "bd0d4fe0"],
        ["3db95811", "bd0d4fde"],
      ],
    })
    function permute(head: typeof hints, tail: typeof hints) {
      if (!tail.length) expect(applyLayerFeedback([belief], head, [])).toStrictEqual(result)
      for (const item of tail)
        permute(
          [...head, item],
          tail.filter((other) => other !== item),
        )
    }
    permute([], hints)
  })
}

test("UP-103 a finite score stays finite if only the intermediate ratio overflows", () => {
  const probe = orderOracle.observations.find((row) => row.issue === "UP-103")
  if (!probe?.input.confidence || !probe.input.score) throw new Error("Missing overflow probe")
  expect(probe.expected).toStrictEqual({ confidence: "3d4ccccd", score: "7f800000" })
  const confidence = readF32(probe.input.confidence)
  for (const score of [0, readF32(probe.input.score)]) {
    const result = applyLayerFeedback(
      [{ beliefId: "b", confidence, score, volatility: Math.fround(0.3), stability: 0 }],
      [
        {
          id: "p",
          triggerBeliefIds: ["b"],
          state: "Stable",
          actionKind: "Prefer",
          policyStrength: 1,
        },
      ],
      [],
    )
    expect(result.beliefs[0]?.score).toBe(score === 0 ? 0 : Math.fround(0.05))
  }
})

test("withdrawn policy no longer contributes, causal correction removes remaining signal", () => {
  const input = presentation(1, "single", "negative")
  const history = policyLedger(input)
  const before = JSON.stringify(input.beliefs)
  const target = history.policyHints(input).hints[0],
    source = history.active()[0]
  if (!target || !source) throw new Error("Missing source")
  const preview = () => history.previewLayerFeedback(input, priors(input))
  const first = preview()
  expect(first.entries).toHaveLength(4)
  expect(first.beliefsDampened).toBe(2)
  expect(history.retractPolicyHint(input, target)).toBe(true)
  expect(preview().entries.map((e) => e.sourceId)).toStrictEqual([source.id, source.id])
  expect(history.retract(source, input.at)).toBe(true)
  history.discover(input.window, input.beliefs)
  const result = preview()
  expect(result.beliefsTouched).toBe(0)
  expect(result.entries).toStrictEqual([])
  expect(JSON.stringify(input.beliefs)).toBe(before)
  expect(history.active()).toStrictEqual([])
})

test("volatility must cover exactly the same belief domain once with finite values", () => {
  const input = presentation(1, "single"),
    history = policyLedger(input),
    rows = priors(input)
  const [a, b] = rows
  if (!a || !b) throw new Error("Missing targets")
  for (const bad of [
    [a],
    [a, a],
    [a, b, b],
    [a, { ...b, beliefId: "stale" }],
    [{ ...a, namespace: "other" }, b],
    [a, { ...b, volatility: -0.001 }],
    [a, { ...b, volatility: 1.001 }],
    [a, { ...b, volatility: NaN }],
    [a, { ...b, volatility: Infinity }],
    [a, { ...b, score: 2 }],
    [a, Object.create(b)],
  ]) {
    expect(() => history.previewLayerFeedback(input, bad)).toThrow()
  }
  expect(() => new CausalHistory("other").previewLayerFeedback(input, rows)).toThrow()
  expect(() => new CausalHistory("one").previewLayerFeedback(input, rows)).toThrow()
  expect(() => history.previewLayerFeedback({ ...input, at: input.at + 1 }, rows)).toThrow()
  expect(() => history.previewLayerFeedback({ ...input, origins: [] }, rows)).toThrow()
  expect(history.previewLayerFeedback(input, rows.toReversed())).toStrictEqual(
    history.previewLayerFeedback(input, rows),
  )
})

test("review refuses unstable caller state or forged reports", () => {
  const input = presentation(1, "single"),
    history = policyLedger(input)
  const row = input.beliefs[0]
  if (!row) throw new Error("Missing target")
  for (const patch of [
    { stability: 0 },
    { stability: 1.25 },
    { stability: Infinity },
    { stability: 16777217 },
    { confidence: 0.1 },
    { score: 99 },
  ]) {
    const beliefs = [{ ...row, ...patch }, ...input.beliefs.slice(1)]
    expect(() => history.previewLayerFeedback({ ...input, beliefs }, priors(input))).toThrow()
  }
  const invalid = { ...input, hints: [], patterns: [] }
  expect(() => history.previewLayerFeedback(invalid, priors(input))).toThrow()
  const rows = priors(input)
  let reads = 0
  Object.defineProperty(rows[0], "volatility", {
    get() {
      reads++
      return 0.2
    },
  })
  expect(() => history.previewLayerFeedback(input, rows)).toThrow()
  expect(reads).toBe(0)
  expect(history.active()).toHaveLength(1)
})

test("fixture replay does not depend on source or input order, and cannot change winners", () => {
  const input = presentation(5, "distinct", "negative")
  const history = policyLedger(input)
  const previous = priors(input)
  const review = history.previewLayerFeedback(input, previous)
  const shuffled = {
    ...input,
    origins: input.origins.toReversed(),
    beliefs: input.beliefs.toReversed(),
  }
  expect(history.previewLayerFeedback(shuffled, previous.toReversed())).toStrictEqual(review)
  expect(review.beliefs).toHaveLength(10)
  expect(
    review.entries.every(
      (e) => e.stabilityDeltaApplied === 0 && e.stabilityAfter === e.stabilityBefore,
    ),
  ).toBe(true)
  expect(review.namespace).toBe("one")
  expect(review.at).toBe(input.at)
  expect(review.beliefs.map((b) => b.beliefId)).toStrictEqual(
    input.beliefs.map((b) => b.beliefId).sort(),
  )
})

test("UP-100 a rejected relation only raises uncertainty at very low confidence", () => {
  const base = presentation(1, "single")
  const records = base.window.records.slice(0, 2)
  const origins = base.origins.slice(0, 2).map((row) => ({ ...row, confidence: 0.01 }))
  const beliefs = records.map(({ id, namespace, createdAt }) =>
    resolveBelief({
      group: {
        namespace,
        at: base.at,
        beliefId: id,
        evidence: [{ id, namespace, createdAt, confidence: 0.01, supportMass: 0, conflictMass: 0 }],
      },
      previous: null,
      contradictions: [],
      opposingIds: [],
    }),
  )
  const input = {
    ...base,
    window: { ...base.window, records, links: base.window.links.slice(0, 1) },
    beliefs,
    origins,
  }
  const history = policyLedger(input)
  const result = history.previewLayerFeedback(input, priors(input, 0))
  expect(result.entries.map((e) => e.reason)).toStrictEqual([
    "rejected_pattern:counterevidence=0",
    "rejected_pattern:counterevidence=0",
  ])
  expect(result.beliefsTouched).toBe(2)
  expect(result.netConfidenceDelta).toBe(0)
  expect(
    result.beliefs.every(
      (b) => b.confidence === Math.fround(0.01) && b.volatility === Math.fround(0.03),
    ),
  ).toBe(true)
  expect(result.beliefs.map((b) => b.score)).toStrictEqual(beliefs.map((b) => b.score))
})

test("empty and tied beliefs receive no feedback and cannot export forged confidence", () => {
  const base = presentation(1, "single")
  const evidence = base.window.records.slice(1).map(({ id, namespace, createdAt }) => ({
    id,
    namespace,
    createdAt,
    confidence: 1,
    supportMass: 0,
    conflictMass: 0,
  }))
  const group = { namespace: "one", at: base.at, beliefId: "unresolved", evidence }
  const tied = resolveBelief({ group, previous: null, contradictions: [], opposingIds: ["e00-1"] })
  const empty = resolveBelief({
    group: { ...group, evidence: [], beliefId: "empty" },
    previous: null,
    contradictions: [],
    opposingIds: [],
  })
  const input = { ...base, beliefs: [tied, empty] }
  const history = policyLedger(input)
  expect(tied.state).toBe("unresolved")
  const review = history.previewLayerFeedback(input, priors(input))
  expect(review.beliefs.map((b) => [b.confidence, b.stability])).toStrictEqual([
    [0, 0],
    [1, 0],
  ])
  expect(review.entries).toStrictEqual([])
  const origins = input.origins.map((o) => ({ ...o, confidence: 0.5 }))
  expect(() => history.previewLayerFeedback({ ...input, origins }, priors(input))).toThrow()
})

test("UP-104 a change of exactly one f32 epsilon is posted with no proportional attribution", () => {
  const belief = { beliefId: "b", confidence: 0.5, score: 0.5, volatility: 0, stability: 3 }
  const report = applyLayerFeedback(
    [belief],
    [
      {
        id: "p",
        triggerBeliefIds: ["b"],
        state: "Stable",
        actionKind: "Prefer",
        policyStrength: Math.fround(2 ** -23 / Math.fround(0.05)),
      },
    ],
    [],
  )
  expect(report.beliefsTouched).toBe(1)
  expect(report.netConfidenceDelta).toBe(2 ** -23)
  expect(report.entries[0]?.deltaApplied).toBe(0)
})
