import { expect, test } from "vite-plus/test"
import withdrawals from "../../../fixtures/golden/phase-4/policy-retraction.json" with { type: "json" }
import { presentation, policyLedger } from "./policy-scenario.ts"

for (const {
  name,
  input: { count, kind, ops },
  expected,
} of withdrawals.cases) {
  test("Rust policy withdrawal " + name, () => {
    const input = presentation(count, "single", kind),
      history = policyLedger(input)
    const current = history.active(),
      initial = history.policyHints(input).hints
    const view = () => ({
      hints: history
        .policyHints(input)
        .hints.map(({ id, key, actionKind, state, triggerCausalIds }) => ({
          id,
          key,
          actionKind,
          state,
          causalId: triggerCausalIds[0],
        })),
      surfaced: history.surfacePolicyHints(input).map((h) => h.id),
    })
    expect(view()).toStrictEqual(expected.before)
    const steps = ops.map((i) => {
      const target = initial[i] ?? {
        namespace: "one",
        id: "unknown-id",
        key: "unknown-key",
        lastUpdated: input.at,
      }
      const removed = history.retractPolicyHint(input, target)
      return { removed, view: view() }
    })
    expect(steps).toStrictEqual(expected.steps)
    expect(view()).toStrictEqual(expected.reopened)
    expect(history.policyRetractions()).toHaveLength(steps.filter((s) => s.removed).length)
    expect(history.active()).toStrictEqual(current)
    expect(history.invalidations()).toHaveLength(0)
  })
}
