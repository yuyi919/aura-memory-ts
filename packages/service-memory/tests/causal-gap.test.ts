import { expect, test } from "vite-plus/test"
import gapOracle from "../../../fixtures/golden/phase-4/causal-gap.json" with { type: "json" }
import {
  CausalHistory,
  resolveBelief,
  type CausalWindow,
  type CausalRecord,
  type CausalDiscovery,
} from "../src/index.ts"
import { f32Hex } from "./float-fixture.ts"

const gapPoint = (id: string, createdAt: number): CausalRecord => ({
  id,
  namespace: "one",
  createdAt,
  content: "ok",
  semanticType: "event",
  strength: 0.5,
  metadataOutcome: "positive",
  tags: [],
})
function pairedWindow(n: number, offset = 0): CausalWindow {
  const records = Array.from({ length: 10 }, (_, i) => {
    const pair = Math.floor(i / 2)
    return pair >= n
      ? gapPoint("r" + i, 1600000 + offset)
      : gapPoint((i % 2 ? "e" : "c") + pair, offset + (i % 2) * 800000)
  })
  const links = Array.from({ length: n }, (_, i) => ({
    namespace: "one",
    recordId: "e" + i,
    causedById: "c" + i,
    connections: [],
    connectionTypes: [],
  }))
  return { namespace: "one", records, links }
}
function pairedBeliefs(window: CausalWindow) {
  const { namespace } = window
  return ["C", "E", "D", "F"].slice(0, window.links.length).map((beliefId, i) => {
    const ids = [0, 1].map((j) => (i % 2 ? "e" : "c") + (2 * Math.floor(i / 2) + j))
    const evidence = window.records
      .filter((row) => ids.includes(row.id))
      .map(({ id, createdAt }) => ({
        namespace,
        createdAt,
        id,
        confidence: 1,
        supportMass: 1,
        conflictMass: 0,
      }))
    return resolveBelief({
      group: { namespace, beliefId, evidence, at: 2000000 },
      previous: null,
      contradictions: [],
      opposingIds: [],
    })
  })
}

function currentView(report: CausalDiscovery, history: CausalHistory) {
  return {
    edges: report.extraction.edges.length,
    stable: report.stable,
    candidates: report.patterns.length,
    invalidated: history.invalidations().length,
    averageHex: f32Hex(report.averageStrength),
  }
}

for (const { name, input, issue, expected } of gapOracle.cases) {
  test("original causal lifecycle observation " + issue + " " + name, () => {
    const ledger = new CausalHistory("one")
    const window = pairedWindow(input.shift ? 4 : 2)
    const groups = pairedBeliefs(window)
    const start = ledger.discover(window, groups)
    const { skipped, ...ready } = expected.before
    expect(skipped).toBe(false)
    expect(currentView(start, ledger)).toStrictEqual(ready)
    const target = start.patterns.find((p) => p.key === "one:C→E")
    if (!target) throw new Error("Missing stable target")
    expect(ledger.retract(target, 17)).toBe(true)
    const tomb = ledger.invalidations()
    expect(tomb[0]?.reason).toBe("manual_retraction")
    const retained = { edges: 0, stable: 0, candidates: 0, averageHex: "00000000", invalidated: 1 }
    if (input.remaining !== undefined) {
      expect(issue).toBe("UP-053")
      const blank = {
        ...window,
        records: window.records
          .slice(0, input.remaining === 2 ? 3 : input.remaining)
          .filter((row) => input.remaining !== 2 || row.id.startsWith("c")),
        links: [],
      }
      expect(blank.records).toHaveLength(input.remaining)
      expect(expected.first.edges).toBe(0)
      expect(expected.first.invalidated).toBe(0)
      expect(expected.repeat.skipped).toBe(true)
      expect(expected.repeat.edges).toBe(2)
      for (let i = 0; i < 2; i++) {
        const result = ledger.discover(blank, input.remaining === 10 ? groups : [])
        expect(currentView(result, ledger)).toStrictEqual(retained)
      }
      expect(expected.after?.stable).toBe(1)
      const restored = ledger.discover(window, groups)
      expect(currentView(restored, ledger)).toStrictEqual({ ...retained, edges: 2 })
      expect(ledger.active()).toStrictEqual([])
    } else {
      expect(issue).toBe("UP-054")
      expect(expected.first.averageHex).toBe("3f6774e3")
      expect(expected.shifted?.averageHex).toBe("3ee774e3")
      expect(expected.shifted?.candidates).toBe(2)
      expect(expected.repeat.averageHex).toBe("3ee774e3")
      const current = { edges: 4, stable: 1, candidates: 1, averageHex: "3f6774e3", invalidated: 1 }
      for (const frame of [window, pairedWindow(4, input.shift), pairedWindow(4, input.shift)]) {
        const result = ledger.discover(frame, pairedBeliefs(frame))
        expect(currentView(result, ledger)).toStrictEqual(current)
        expect(result.patterns.map((p) => p.key)).toStrictEqual(["one:D→F"])
        expect([result.supportMet, result.repeated, result.competitionMet]).toStrictEqual([1, 1, 1])
      }
    }
    expect(ledger.invalidations()).toStrictEqual(tomb)
    expect(ledger.invalidations()[0]?.invalidatedAt).toBe(17)
  })
}
