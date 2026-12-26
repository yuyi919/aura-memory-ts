import { expect, test } from "vite-plus/test"
import identityOracle from "../../../fixtures/golden/phase-4/causal-identity.json" with { type: "json" }
import {
  discoverCausalPatterns,
  resolveBelief,
  type CausalDiscovery,
  type CausalWindow,
  type CausalRecord,
  type BeliefResolution,
} from "../src/index.ts"
import { f32Hex } from "./float-fixture.ts"

function paired(pairs: number, namespace = "one"): CausalWindow {
  const records: CausalRecord[] = Array.from({ length: 10 }, (_, i) => {
    const active = i < 2 * pairs
    const id = active ? (i % 2 ? "e" : "c") + Math.floor(i / 2) : "blank" + (i - 2 * pairs)
    return {
      id,
      namespace,
      content: id,
      semanticType: "event",
      tags: ["same"],
      strength: 0.5,
      metadataOutcome: "positive",
      createdAt: active ? (i % 2) * 800000 : 1600000,
    }
  })
  const links = Array.from({ length: pairs }, (_, i) => ({
    namespace,
    recordId: "e" + i,
    causedById: "c" + i,
    connections: [],
    connectionTypes: [],
  }))
  return { namespace, records, links }
}

function bindRows(
  window: CausalWindow,
  beliefId: string,
  ids: string[],
  opposingIds: string[] = [],
): BeliefResolution {
  const at = 1600000
  const { namespace } = window
  return resolveBelief({
    group: {
      namespace,
      beliefId,
      at,
      evidence: ids.map((id) => {
        const row = window.records.find((r) => r.id === id)
        if (!row) throw new Error("Missing record")
        return {
          namespace,
          id,
          createdAt: row.createdAt,
          confidence: opposingIds.includes(id) ? 0.1 : 1,
          supportMass: 0,
          conflictMass: 0,
        }
      }),
    },
    previous: null,
    contradictions: [],
    opposingIds,
  })
}

function twoGroups(window: CausalWindow, split?: string) {
  return [
    bindRows(window, "C", ["c0", "c1"], split === "C" ? ["c1"] : []),
    bindRows(window, "E", ["e0", "e1"], split === "E" ? ["e1"] : []),
  ]
}

function measured({ extraction, patterns, stable }: CausalDiscovery) {
  const totals = (side: "positive" | "negative") =>
    patterns.reduce((n, p) => n + p.score.evidence.signals[side], 0)
  return {
    keys: patterns.map((p) => p.key),
    stable,
    candidates: patterns.length,
    edges: extraction.edges.length,
    positive: totals("positive"),
    negative: totals("negative"),
  }
}

function observed({
  keys,
  stable,
  candidates,
  edges,
  positive,
  negative,
}: ReturnType<typeof measured>) {
  return { keys, stable, candidates, edges, positive, negative }
}

for (const { name, issue, input, expected } of identityOracle.cases) {
  test("original discovery observation " + issue + " " + name, () => {
    const window = paired(input.pairs, input.namespace)
    if (input.split && expected.winningRecords) {
      expect(issue).toBe("UP-049")
      expect(expected.stable).toBe(1)
      expect(expected.keys).toStrictEqual(["one:C→E"])
      const beliefs = twoGroups(window, input.split)
      const result = discoverCausalPatterns(window, beliefs)
      expect(result.extraction.explicitCount).toBe(2)
      expect(result.patterns).toHaveLength(2)
      expect(result.rejected).toBe(2)
      expect(result.stable).toBe(0)
      const winning = result.patterns.find((p) => p.key === "one:C→E")
      expect(
        input.split === "C" ? winning?.causeRecordIds : winning?.effectRecordIds,
      ).toStrictEqual(expected.winningRecords)
      expect(winning?.score.evidence.competingSupport).toBe(input.split === "E" ? 1 : 0)
      return
    }
    if (input.bindings && expected.keys) {
      expect(issue).toBe("UP-050")
      const beliefs = input.bindings.map(([bid, rid]) => {
        if (!bid || !rid) throw new Error("Missing fixture identity")
        return bindRows(window, bid, [rid])
      })
      const result = discoverCausalPatterns(window, beliefs)
      expect(expected.kept).toBe(1)
      expect(result.patterns).toHaveLength(input.pairs)
      expect(new Set(result.patterns.map((p) => p.key)).size).toBe(input.pairs)
      expect(new Set(result.patterns.map((p) => p.id)).size).toBe(input.pairs)
      if (input.namespace) {
        expect(expected.keys).toStrictEqual(["one:A:B→C"])
        expect(result.patterns[0]?.key === expected.keys[0]).toBe(input.namespace === "one")
      } else {
        expect(expected.candidates).toBe(name === "arrow" ? 2 : 1)
        expect(result.patterns.flatMap((p) => p.causeRecordIds).sort()).toStrictEqual(["c0", "c1"])
        expect(result.patterns.flatMap((p) => p.effectRecordIds).sort()).toStrictEqual(["e0", "e1"])
      }
      return
    }
    if (input.change && expected.before && expected.cached && expected.fresh) {
      expect(issue).toBe("UP-051")
      const bindings = twoGroups(window)
      const before = discoverCausalPatterns(window, bindings)
      expect(measured(before)).toStrictEqual(observed(expected.before))
      expect(expected.cached).toStrictEqual({ ...expected.before, skipped: true })
      const records = window.records.map((row) => {
        if (input.change === "outcome" && row.id.startsWith("e"))
          return { ...row, metadataOutcome: "negative" }
        if (input.change === "strength" && row.id === "e0") return { ...row, strength: 0 }
        return row
      })
      const fresh = discoverCausalPatterns(
        { ...window, records },
        input.change === "groups" ? [] : bindings,
      )
      expect(measured(fresh)).toStrictEqual(observed(expected.fresh))
      if (input.change === "outcome") {
        expect(before.patterns[0]?.score.assessment.kind).toBe("causes")
        expect(fresh.patterns[0]?.score.assessment.kind).toBe("refutes")
      } else expect(fresh.stable).toBe(0)
      return
    }
    expect(issue).toBe("UP-052")
    expect(expected.averages).toStrictEqual(["3ee6eda4", "3ee6eda5"])
    const first = discoverCausalPatterns(window, twoGroups(window))
    expect(first.patterns).toHaveLength(4)
    expect(f32Hex(first.averageStrength)).toBe("3ee6eda4")
    for (let i = 0; i < 10; i++) {
      const shifted = {
        ...window,
        records: [...window.records.slice(i), ...window.records.slice(0, i)],
        links: window.links.toReversed(),
      }
      expect(discoverCausalPatterns(shifted, twoGroups(shifted).toReversed())).toStrictEqual(first)
    }
  })
}
