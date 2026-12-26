import { expect, test } from "vite-plus/test"
import volatilityIssues from "../../../fixtures/golden/phase-4/discovery-volatility.json" with { type: "json" }
import { DiscoveryRound, type DiscoveryInput, type DiscoveryRecord } from "../src/index.ts"
import { debt, discoveryInput } from "./discovery-input.ts"
import { f32Hex } from "./float-fixture.ts"

function observed(round: DiscoveryRound, previous?: DiscoveryRound) {
  const b = round.belief.beliefs.find(({ hypotheses }) =>
    hypotheses.some((h) => h.prototypeRecordIds.includes("a")),
  )
  const target = round.feedback.beliefs.find((r) => r.beliefId === b?.beliefId)
  if (!b || !target) throw new Error("Missing competing claim")
  return {
    retained: previous?.belief.beliefs.some((r) => r.beliefId === b.beliefId) ?? false,
    touched: round.feedback.beliefsTouched,
    winner: b.hypotheses.find((h) => h.id === b.winnerId)?.prototypeRecordIds,
    volatility: f32Hex(target.volatility),
  }
}

for (const { name, input, expected } of volatilityIssues.cases) {
  test("UP-111 carries pressure only with the same evidence and winner " + name, () => {
    const [a, b] = input.steps
    const [start, end] = expected.steps
    if (!a || !b || !start || !end) throw new Error("Missing volatility sample")
    const prior = new DiscoveryRound(discoveryInput(a.records, a.contradictions), debt)
    expect(observed(prior)).toStrictEqual(start)
    const current = new DiscoveryRound(discoveryInput(b.records, b.contradictions), debt, prior)
    expect(current.feedback.entries).toHaveLength(0)
    expect(end.volatility).toBe("3cf5c28f")
    expect(end.retained).toBe(true)
    const changed = name === "source" || name === "sign"
    expect(observed(current, prior)).toStrictEqual({
      ...end,
      retained: !changed,
      volatility: name === "same" ? end.volatility : "00000000",
    })
    expect(current.stability.belief.churn).toBe(changed ? 1 : 0)
    expect(current.belief.report.churnRate).toBe(name === "winner" ? 0.5 : 0)
    const other = current.belief.beliefs.find(({ hypotheses }) =>
      hypotheses.some((h) => h.prototypeRecordIds.includes("c")),
    )
    expect(
      f32Hex(current.feedback.beliefs.find((r) => r.beliefId === other?.beliefId)?.volatility ?? 0),
    ).toBe("3cf5c28f")
  })
}

function migration() {
  return discoveryInput(
    [0, 1].flatMap((i) => [
      { id: "a" + i, content: "Run a migration", tags: ["deploy"], createdAt: 0, causedById: null },
      {
        id: "e" + i,
        content: "Migration completed",
        tags: ["result"],
        createdAt: 800000,
        causedById: "a" + i,
        metadataOutcome: "positive",
      },
    ]),
  )
}

function corrections(first: DiscoveryRound) {
  const hint = first.policy.hints[0],
    cause = first.causal.patterns[0]
  if (!hint || !cause) throw new Error("Missing policy or cause")
  const { namespace, id, key, lastUpdated } = hint
  return {
    retractions: [
      { target: { namespace, id, key, lastUpdated }, reason: "Do not suggest this rollout" },
    ],
    invalidations: [
      { target: { namespace, id: cause.id, key: cause.key }, reason: "Not a direct dependency" },
    ],
  }
}

test("a branch cannot change its sibling or its own sources during adjudication", () => {
  const input = migration()
  const first = new DiscoveryRound(input, (round) => {
    for (const row of input.records) {
      Reflect.set(row.record.row.graph.record, "content", "Overwritten in host")
      Reflect.set(row, "metadataOutcome", "negative")
      Reflect.deleteProperty(row.record.row.graph, "causedById")
    }
    return debt(round)
  })
  expect(first.policy.stable).toBe(1)
  expect(first.causal.extraction.explicitCount).toBe(2)
  const pattern = first.causal.patterns[0],
    hint = first.policy.hints[0]
  if (!pattern || !hint) throw new Error("Missing discovery")
  expect(Reflect.set(pattern.causeRecordIds, 0, "fake")).toBe(false)
  expect(Reflect.set(hint, "actionKind", "Avoid")).toBe(false)
  expect(Reflect.set(first.stability.policy, "added", 0)).toBe(false)
  expect(Reflect.set(first.feedback.beliefs, 0, {})).toBe(false)
  expect(Reflect.set(first, "belief", {})).toBe(false)
  const { retractions, invalidations } = corrections(first)
  const current = { ...migration(), at: 1_000_001 }
  const withdrawn = new DiscoveryRound({ ...current, retractions }, debt, first)
  expect(withdrawn.policy.hints).toHaveLength(0)
  expect(withdrawn.surfacePolicyHints()).toHaveLength(0)
  expect(withdrawn.policyRetractions()[0]?.retractedAt).toBe(first.belief.at)
  expect(withdrawn.causal.patterns).toHaveLength(1)
  expect(withdrawn.stability.policy.dropped).toBe(1)
  const both = new DiscoveryRound({ ...current, invalidations }, debt, withdrawn)
  expect(both.stability.causal.dropped).toBe(1)
  expect(both.invalidations()[0]?.invalidatedAt).toBe(current.at)
  expect(both.policyRetractions()).toStrictEqual(withdrawn.policyRetractions())
  const away = new DiscoveryRound(discoveryInput([]), debt, first)
  expect(away.stability.belief.churn).toBe(2)
  expect(away.stability.causal.dropped).toBe(1)
  const empty = new DiscoveryRound({ ...current, records: [] }, debt, both)
  const again = new DiscoveryRound(current, debt, empty)
  expect(again.invalidations()).toStrictEqual(both.invalidations())
  expect(again.causal.patterns).toHaveLength(0)
  expect(again.feedback.entries).toHaveLength(0)
  expect(again.policy.hints).toHaveLength(0)
  expect(new DiscoveryRound(current, debt, withdrawn).policy.hints).toHaveLength(0)
  expect(withdrawn.invalidations()).toHaveLength(0)
  expect(first.invalidations()).toHaveLength(0)
  expect(first.policyRetractions()).toHaveLength(0)
  const sibling = new DiscoveryRound(current, debt, first)
  expect(sibling.stability.policy.retained).toBe(1)
  expect(sibling.surfacePolicyHints()).toHaveLength(1)
  expect(sibling.surfacePolicyHints(0)).toHaveLength(0)
})

test("corrections require active prior targets and commit together", () => {
  const input = migration()
  const first = new DiscoveryRound(input, debt)
  const { retractions, invalidations } = corrections(first)
  const [withdraw] = retractions,
    [invalidate] = invalidations
  if (!withdraw || !invalidate) throw new Error("Missing target")
  const change = { ...input, retractions, invalidations }
  expect(() => new DiscoveryRound(change, debt)).toThrow()
  expect(() => new DiscoveryRound(change, () => [], first)).toThrow()
  expect(
    () => new DiscoveryRound({ ...change, retractions: [withdraw, withdraw] }, debt, first),
  ).toThrow()
  expect(
    () => new DiscoveryRound({ ...change, invalidations: [invalidate, invalidate] }, debt, first),
  ).toThrow()
  expect(
    () =>
      new DiscoveryRound(
        {
          ...change,
          invalidations: [{ ...invalidate, target: { ...invalidate.target, key: "stale" } }],
        },
        debt,
        first,
      ),
  ).toThrow()
  expect(
    () =>
      new DiscoveryRound(
        {
          ...change,
          retractions: [{ ...withdraw, target: { ...withdraw.target, lastUpdated: 0 } }],
        },
        debt,
        first,
      ),
  ).toThrow()
  expect(
    () =>
      new DiscoveryRound(
        { ...change, invalidations: [{ ...invalidate, reason: " " }] },
        debt,
        first,
      ),
  ).toThrow()
  const later = new DiscoveryRound(change, debt, first)
  expect(later.policyRetractions()).toHaveLength(1)
  expect(later.invalidations()).toHaveLength(1)
  expect(() => new DiscoveryRound({ ...input, invalidations }, debt, later)).toThrow()
  expect(() => new DiscoveryRound({ ...input, retractions }, debt, later)).toThrow()
  expect(new DiscoveryRound(input, debt, first).policy.stable).toBe(1)
})

test("UP-109 current verdicts are complete and shared by concepts, policy and feedback", () => {
  const input = migration(),
    first = new DiscoveryRound(input, debt)
  expect(() => new DiscoveryRound(input, () => [])).toThrow()
  expect(() => new DiscoveryRound(input, (r) => [...debt(r), ...debt(r)])).toThrow()
  expect(
    () => new DiscoveryRound(input, (r) => debt(r).map((v) => ({ ...v, namespace: "elsewhere" }))),
  ).toThrow()
  const edits = input.records.map((item) => ({ ...item, createdAt: item.createdAt + 1 }))
  expect(
    () => new DiscoveryRound({ ...input, records: edits }, () => debt(first.belief), first),
  ).toThrow()
  const refuted = new DiscoveryRound(
    input,
    (r) => debt(r).map((v) => ({ ...v, worldVerdict: "Refuted" })),
    first,
  )
  expect(refuted.concept.excluded).toHaveLength(2)
  expect(first.policy.stable).toBe(1)
  expect(first.causal.patterns[0]?.score.assessment.state).toBe("Candidate")
  expect(refuted.causal).toStrictEqual(first.causal)
  expect(refuted.policy.hints).toHaveLength(0)
  expect(refuted.feedback.beliefsBoosted).toBe(0)
  expect(refuted.surfacePolicyHints()).toHaveLength(0)
})

function changeGraph(
  input: DiscoveryInput,
  apply: (
    g: DiscoveryRecord["record"]["row"]["graph"],
  ) => DiscoveryRecord["record"]["row"]["graph"],
): DiscoveryInput {
  return {
    ...input,
    records: input.records.map((item) => ({
      ...item,
      record: { ...item.record, row: { ...item.record.row, graph: apply(item.record.row.graph) } },
    })),
  }
}

test("use half-open visibility for every layer and skip expired or absent endpoints", () => {
  const input = migration()
  const window = changeGraph(input, (g) => ({
    ...g,
    record: {
      ...g.record,
      ...(g.record.id === "a0" ? { validUntil: input.at } : { validFrom: input.at }),
    },
  }))
  expect(new DiscoveryRound(window, debt).causal.extraction.explicitCount).toBe(1)
  const orphan = changeGraph(input, (g) =>
    g.record.id.startsWith("e")
      ? { ...g, causedById: "absent", connectionTypes: [{ id: "absent", kind: "causal" }] }
      : g,
  )
  expect(new DiscoveryRound(orphan, debt).causal.extraction.explicitCount).toBe(0)
  const weak = changeGraph(input, (g) => ({ ...g, strength: 0 }))
  const observedWeak = new DiscoveryRound(weak, debt)
  expect(observedWeak.belief.beliefs).toHaveLength(0)
  expect(observedWeak.causal.extraction.explicitCount).toBe(2)
  const typed = changeGraph(input, (g) =>
    g.record.id === "a0" ? { ...g, connectionTypes: [{ id: "e1", kind: "causal" }] } : g,
  )
  expect(new DiscoveryRound(typed, debt).causal.extraction.explicitCount).toBe(3)
  const self = changeGraph(input, (g) => ({ ...g, causedById: g.record.id }))
  expect(() => new DiscoveryRound(self, debt)).toThrow()
})

test("reject forged histories, reversed time, incomplete evidence and accessor data", () => {
  const input = migration()
  const first = new DiscoveryRound(input, debt)
  expect(() => new DiscoveryRound(input, debt, Object.create(first))).toThrow()
  expect(() => new DiscoveryRound({ ...input, at: 999999 }, debt, first)).toThrow()
  expect(
    () => new DiscoveryRound({ ...input, namespace: "another", records: [] }, debt, first),
  ).toThrow()
  expect(() => new DiscoveryRound({ ...input, at: 0 }, debt)).toThrow()
  expect(() => new DiscoveryRound({ ...input, records: Array<DiscoveryRecord>(2) }, debt)).toThrow()
  const [row] = input.records
  if (!row) throw new Error("Missing row")
  let calls = 0
  const bad = {
    ...row,
    get claimCertainty() {
      calls++
      return "certain"
    },
  }
  expect(() => new DiscoveryRound({ ...input, records: [bad] }, debt)).toThrow()
  const { retractions } = corrections(first)
  const [item] = retractions
  if (!item) throw new Error("Missing policy")
  const target = {
    ...item.target,
    get lastUpdated() {
      calls++
      return input.at
    },
  }
  expect(
    () => new DiscoveryRound({ ...input, retractions: [{ ...item, target }] }, debt, first),
  ).toThrow()
  expect(calls).toBe(0)
})

test("failed discovery after staging both corrections leaves the prior branch usable", () => {
  const input = migration()
  const first = new DiscoveryRound(input, debt)
  const changes = corrections(first)
  const invalid = changeGraph(input, (g) => ({ ...g, causedById: g.record.id }))
  let called = 0
  expect(
    () =>
      new DiscoveryRound(
        { ...invalid, ...changes },
        (round) => {
          called++
          return debt(round)
        },
        first,
      ),
  ).toThrow()
  expect(called).toBe(1)
  expect(first.invalidations()).toHaveLength(0)
  expect(first.policyRetractions()).toHaveLength(0)
  expect(new DiscoveryRound(input, debt, first).policy.stable).toBe(1)
  const retry = new DiscoveryRound({ ...input, ...changes }, debt, first)
  expect(retry.policyRetractions()).toHaveLength(1)
  expect(retry.invalidations()).toHaveLength(1)
})

test("UP-110 a single refuted side takes precedence over a host confirmation", () => {
  for (const side of ["a", "e"]) {
    const marked = changeGraph(migration(), (g) =>
      g.record.id.startsWith(side)
        ? { ...g, record: { ...g.record, tags: [...(g.record.tags ?? []), "consequence-refute"] } }
        : g,
    )
    const round = new DiscoveryRound(marked, (b) =>
      debt(b).map((v) => ({ ...v, worldVerdict: "Confirmed" })),
    )
    expect(round.concept.excluded.map((row) => row.reason)).toStrictEqual(["refutedRecord"])
    expect(round.causal.patterns).toHaveLength(1)
    expect(
      round.policy.hints.some((h) => h.actionKind === "Prefer" || h.actionKind === "Recommend"),
    ).toBe(false)
    expect(round.feedback.beliefsBoosted).toBe(0)
  }
})
