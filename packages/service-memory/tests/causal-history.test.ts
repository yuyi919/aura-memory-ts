import { expect, test } from "vite-plus/test"
import historyOracle from "../../../fixtures/golden/phase-4/causal-history.json" with { type: "json" }
import { CausalHistory, resolveBelief } from "../src/index.ts"

type Step = {
  op: string
  key?: string
  reason?: string
  recordId?: string
  beliefIds?: string[]
  grouped?: boolean
  pairs?: string[]
  offset?: number
}

function observeStep(history: CausalHistory, step: Step, at: number) {
  const namespace = "one"
  let changed: boolean | null = null
  let removed: readonly string[] = []
  if (step.op === "discover" && step.pairs && step.offset !== undefined) {
    const { pairs, offset } = step
    const records = ["c", "e"].flatMap((side) =>
      pairs.map((pair) => {
        const id = side + pair
        return {
          namespace,
          id,
          content: id,
          semanticType: "event",
          strength: 0.5,
          tags: ["same"],
          metadataOutcome: "positive",
          createdAt: offset + (side === "c" ? 0 : 800000),
        }
      }),
    )
    const links = pairs.map((p) => ({
      namespace,
      recordId: "e" + p,
      causedById: "c" + p,
      connections: [],
      connectionTypes: [],
    }))
    const beliefs = step.grouped
      ? ["C", "E"].map((beliefId) => {
          const evidence = records
            .filter((r) => r.id.startsWith(beliefId.toLowerCase()))
            .map(({ id, createdAt }) => ({
              id,
              namespace,
              createdAt,
              confidence: 1,
              supportMass: 1,
              conflictMass: 0,
            }))
          return resolveBelief({
            group: { namespace, beliefId, evidence, at: offset + 800000 },
            opposingIds: [],
            contradictions: [],
            previous: null,
          })
        })
      : []
    const result = history.discover({ namespace, records, links }, beliefs)
    expect(result.extraction.explicitCount).toBe(pairs.length)
    expect(result.extraction.temporalCount).toBe(0)
    expect(result.patterns.map((p) => p.id)).toStrictEqual(history.active().map((p) => p.id))
  } else if (step.op === "remove" && step.recordId && step.beliefIds) {
    removed = history.removeRecordProvenance({
      namespace,
      recordId: step.recordId,
      beliefIds: step.beliefIds,
    })
  } else if (step.key && (step.op === "invalidate" || step.op === "retract")) {
    const ref = [...history.active(), ...history.invalidations()].find(
      (p) => p.key === step.key,
    ) ?? { namespace, key: step.key, id: "unknown" }
    changed =
      step.op === "retract" ? history.retract(ref, at) : history.invalidate(ref, at, step.reason)
  } else throw new Error("Malformed lifecycle fixture")
  return {
    changed,
    removed,
    active: history
      .active()
      .map((p) => p.id)
      .sort(),
    tombstones: history.invalidations().map(({ id, key, reason, invalidatedAt }) => ({
      id,
      key,
      reason,
      hasTime: Number.isFinite(invalidatedAt),
    })),
  }
}

for (const { name, input, expected } of historyOracle.cases) {
  test("Rust causal lifecycle " + name, () => {
    const history = new CausalHistory("one")
    expect(input.steps.map((row, index) => observeStep(history, row, index))).toStrictEqual(
      expected,
    )
  })
}
