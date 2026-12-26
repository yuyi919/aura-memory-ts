import { expect, test } from "vite-plus/test"
import sourceRounds from "../../../fixtures/golden/phase-4/discovery-round.json" with { type: "json" }
import { DiscoveryRound, previewCognitiveRerank, type RerankEvidence } from "../src/index.ts"
import { debt, discoveryInput } from "./discovery-input.ts"

test("Snapshot outputs can drive all four layers directly, with independent per-layer limits", () => {
  let count = 0
  const applied = new Set<string>()
  for (const { input } of sourceRounds.cases) {
    let previous: DiscoveryRound | undefined
    for (const step of input.steps) {
      const data = discoveryInput(step.records)
      const current: DiscoveryRound = new DiscoveryRound(data, debt, previous)
      previous = current
      const { namespace, at } = current.belief
      const records = data.records.map((row) => row.record.row.graph.record)
      const base = { namespace, at, records }
      const hits = records.map((record, i) => ({ record, score: Math.fround(1 - i / 1000) }))
      const signals = [
        { beliefs: current.belief.beliefs },
        { concepts: current.concept.discovery.candidates },
        { causal: { mode: current.causal.mode, patterns: current.causal.patterns } },
        { hints: current.policy.hints },
      ]
      const all: RerankEvidence = {
        ...base,
        beliefs: current.belief.beliefs,
        concepts: current.concept.discovery.candidates,
        causal: { mode: current.causal.mode, patterns: current.causal.patterns },
        hints: current.policy.hints,
      }
      const result = previewCognitiveRerank(all, hits, 3)
      expect(result.reports.map((row) => row.layer)).toStrictEqual([
        "belief",
        "concept",
        "causal",
        "policy",
      ])
      let page: typeof result.hits = hits
      for (const [i, signal] of signals.entries()) {
        const one = previewCognitiveRerank({ ...base, ...signal }, page, 3)
        const report = one.reports[0]
        expect(report).toStrictEqual(result.reports[i])
        if (report?.wasApplied) applied.add(report.layer)
        expect(one.hits).toHaveLength(page.length)
        const index = new Map(page.map((item, j) => [item.record.id, j]))
        for (const [j, item] of one.hits.entries()) {
          const old = index.get(item.record.id)
          if (old === undefined || Math.abs(old - j) > 2 || !index.delete(item.record.id))
            throw new Error("Invalid layer permutation")
        }
        page = one.hits
      }
      expect(result.hits).toStrictEqual(page)
      count++
    }
  }
  expect(count).toBe(88)
  expect([...applied].sort()).toStrictEqual(["belief", "causal", "concept", "policy"])
})
