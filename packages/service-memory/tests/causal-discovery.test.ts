import { expect, test } from "vite-plus/test"
import discoveryOracle from "../../../fixtures/golden/phase-4/causal-discovery.json" with { type: "json" }
import {
  discoverCausalPatterns,
  resolveBelief,
  type CausalDiscovery,
  type CausalPattern,
  type CausalWindow,
  type CausalEvidenceMode,
} from "../src/index.ts"
import { f32Hex } from "./float-fixture.ts"

type Example = (typeof discoveryOracle.cases)[number]["input"]

function history(input: {
  records: readonly { id: string; createdAt: number; outcome?: string; causedById?: string }[]
}): CausalWindow {
  const namespace = "one"
  return {
    namespace,
    records: input.records.map(({ id, createdAt, outcome }) => ({
      namespace,
      id,
      createdAt,
      content: id,
      strength: 0.5,
      semanticType: "event",
      tags: ["same"],
      ...(outcome !== undefined ? { metadataOutcome: outcome } : {}),
    })),
    links: input.records.flatMap(({ id, causedById }) =>
      causedById === undefined
        ? []
        : [{ namespace, recordId: id, causedById, connections: [], connectionTypes: [] }],
    ),
  }
}

function restore(window: CausalWindow, input: Example) {
  const { namespace, records } = window
  const at = Math.max(0, ...records.map((row) => row.createdAt))
  return input.beliefs.map(({ beliefId, state, winnerId, hypotheses }) => {
    const evidence = hypotheses.flatMap((h) =>
      h.recordIds.map((id) => {
        const row = records.find((r) => r.id === id)
        if (!row) throw new Error("Missing fixture record")
        return {
          id,
          namespace,
          createdAt: row.createdAt,
          validFrom: at,
          confidence: !winnerId || winnerId === h.id ? 1 : 0.1,
          supportMass: 0,
          conflictMass: 0,
        }
      }),
    )
    const result = resolveBelief({
      group: { namespace, beliefId, at, evidence },
      previous: null,
      contradictions: [],
      opposingIds: hypotheses[1]?.recordIds ?? [],
    })
    expect(result.state).toBe(state)
    expect(result.winnerId).toBe(winnerId)
    expect(result.hypotheses.map((h) => h.id)).toStrictEqual(hypotheses.map((h) => h.id))
    return result
  })
}

const projected = (pattern: CausalPattern) => {
  const { id, key, causeBeliefId, effectBeliefId, causeRecordIds, effectRecordIds, score } = pattern
  const { evidence: e, assessment } = score
  return {
    id,
    key,
    causeBeliefIds: causeBeliefId ? [causeBeliefId] : [],
    effectBeliefIds: effectBeliefId ? [effectBeliefId] : [],
    causeRecordIds,
    effectRecordIds,
    support: assessment.support,
    explicit: e.explicitSupport,
    temporal: e.temporalSupport,
    windows: e.temporalWindows,
    variants: e.effectSignatures,
    positive: e.signals.positive,
    negative: e.signals.negative,
    counterevidence: e.competingSupport,
    explicitTotal: e.explicitSupport + e.competingSupport,
    explicitVariants: Number(e.explicitSupport > 0) + e.competingOutcomes,
    liftHex: f32Hex(e.normalizedLift),
    temporalHex: f32Hex(score.temporalConsistency),
    stabilityHex: f32Hex(score.outcomeStability),
    strengthHex: f32Hex(e.strength),
    state: assessment.state,
  }
}

function report(
  { mode, extraction, patterns, averageStrength, ...gates }: CausalDiscovery,
  rule: CausalEvidenceMode,
) {
  expect(mode).toBe(rule)
  expect(extraction.namespace).toBe("one")
  expect(patterns.every((p) => p.namespace === "one")).toBe(true)
  return {
    edges: extraction.edges.length,
    explicit: extraction.explicitCount,
    temporal: extraction.temporalCount,
    patterns: patterns.map(projected),
    candidates: patterns.length,
    ...gates,
    averageHex: f32Hex(averageStrength),
  }
}

for (const { name, input, expected } of discoveryOracle.cases) {
  test("Rust public causal discovery " + name, () => {
    const window = history(input)
    const beliefs = restore(window, input)
    const policy = input.mode
    if (
      policy !== "StrictRepeatedWindows" &&
      policy !== "ExplicitTrusted" &&
      policy !== "TemporalClusterRecovery"
    )
      throw new Error("Unexpected evidence mode")
    const result = discoverCausalPatterns(window, beliefs, policy)
    expect(report(result, policy)).toStrictEqual(expected)
    const reverse = beliefs.toReversed().map((b) => ({
      ...b,
      hypotheses: b.hypotheses
        .toReversed()
        .map((h) => ({ ...h, prototypeRecordIds: h.prototypeRecordIds.toReversed() })),
    }))
    expect(
      discoverCausalPatterns(
        { ...window, records: window.records.toReversed(), links: window.links.toReversed() },
        reverse,
        policy,
      ),
    ).toStrictEqual(result)
  })
}
