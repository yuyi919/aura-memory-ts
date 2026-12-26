import { expect, test } from "vite-plus/test"
import rebuilt from "../../../fixtures/golden/phase-4/policy-rebuild.json" with { type: "json" }
import { CausalHistory, type PolicyInput } from "../src/index.ts"
import { presentation, policyLedger } from "./policy-scenario.ts"
import { f32Hex } from "./float-fixture.ts"

function firstHint(history: CausalHistory, input: PolicyInput) {
  const hint = history.policyHints(input).hints[0]
  if (!hint) throw new Error("Missing policy")
  return hint
}

for (const {
  name,
  issue,
  input: { kind, gap },
  expected,
} of rebuilt.cases) {
  test(issue + " a retracted policy stays hidden after rediscovery " + name, () => {
    const base = presentation(1, "single", kind)
    const records = base.window.records.map((row) => ({ ...row, content: row.id }))
    const input = { ...base, window: { ...base.window, records } }
    const history = policyLedger(input)
    const target = firstHint(history, input)
    expect(target.key).toBe(expected.key)
    expect(target.actionKind).toBe(expected.actionKind)
    expect(f32Hex(target.policyStrength)).toBe(expected.policyHex)
    const ids = () => history.surfacePolicyHints(input).map((h) => h.id)
    expect(ids()).toStrictEqual(expected.before)
    expect(history.retractPolicyHint(input, target)).toBe(expected.removed)
    expect(ids()).toStrictEqual(expected.immediate)
    expect(expected.reopened).toStrictEqual([])
    expect(expected.rebuilt).toStrictEqual(expected.before)
    expect(expected.sameKey && expected.sameScore).toBe(true)
    if (gap) history.discover({ namespace: "one", records: [], links: [] })
    expect(history.discover(input.window, input.beliefs).patterns).toHaveLength(1)
    expect(ids()).toStrictEqual([])
    expect(history.policyHints(input)).toStrictEqual({
      hints: [],
      stable: 0,
      rejected: 0,
      suppressed: 0,
      averageStrength: 0,
    })
    expect(history.active()).toHaveLength(1)
    expect(history.invalidations()).toHaveLength(0)
    expect(history.policyRetractions()).toHaveLength(1)
  })
}

test("a different action survives, switching back stays withdrawn and audit entries are independent", () => {
  const old = presentation(1, "single"),
    history = policyLedger(old)
  const initial = firstHint(history, old)
  expect(history.retractPolicyHint(old, initial, "ignore")).toBe(true)
  const change = presentation(1, "single", "negative")
  history.discover(change.window, change.beliefs)
  const next = firstHint(history, change)
  expect(next.actionKind).toBe("Avoid")
  expect(next.triggerCausalIds).toStrictEqual(initial.triggerCausalIds)
  expect(history.surfacePolicyHints(change)[0]?.id).toBe(next.id)
  expect(history.retractPolicyHint(change, initial)).toBe(false)
  expect(history.retractPolicyHint(change, next)).toBe(true)
  history.discover(old.window, old.beliefs)
  expect(history.surfacePolicyHints(old)).toHaveLength(0)
  const withdrawn = history.policyRetractions()
  expect(withdrawn.map((h) => h.key)).toStrictEqual([next.key, initial.key])
  expect(withdrawn[1]).toStrictEqual({
    id: initial.id,
    namespace: "one",
    key: initial.key,
    causalId: initial.triggerCausalIds[0],
    retractedAt: old.at,
    actionKind: "Prefer",
    reason: "ignore",
  })
  const entry = withdrawn[0]
  if (!entry) throw new Error("Missing policy withdrawal")
  expect(Reflect.set(entry, "reason", "overwrite")).toBe(false)
  Reflect.set(withdrawn, "length", 0)
  expect(history.policyRetractions().map((h) => h.reason)).toStrictEqual([
    "manual_retraction",
    "ignore",
  ])
  expect(history.active()).toHaveLength(1)
  expect(policyLedger(old).surfacePolicyHints(old)[0]?.id).toBe(initial.id)
})

test("withdrawing a caution does not promote its conflicting positive alternative", () => {
  const input = presentation(2, "single")
  const links = input.window.links.map((link) => ({ ...link, causedById: "c00" }))
  const records = input.window.records.map((row) =>
    row.id.startsWith("e01") ? { ...row, metadataOutcome: "negative" } : row,
  )
  const current = { ...input, window: { ...input.window, records, links } }
  const history = new CausalHistory("one")
  history.discover(current.window, current.beliefs, "ExplicitTrusted")
  const { hints } = history.policyHints(current)
  const avoid = hints.find((h) => h.actionKind === "Avoid"),
    prefer = hints.find((h) => h.actionKind === "Prefer")
  if (!avoid || !prefer) throw new Error("Missing conflict")
  expect(prefer.state).toBe("Suppressed")
  expect(history.retractPolicyHint(current, avoid)).toBe(true)
  expect(history.policyHints(current)).toStrictEqual({
    hints: [prefer],
    suppressed: 1,
    stable: 0,
    rejected: 0,
    averageStrength: prefer.policyStrength,
  })
  expect(history.surfacePolicyHints(current)).toHaveLength(0)
  expect(history.retractPolicyHint(current, prefer)).toBe(true)
  expect(history.policyRetractions()).toHaveLength(2)
  expect(history.active()).toHaveLength(2)
})

test("replacements update the last known provenance even when both snapshots go quiet", () => {
  const old = presentation(1, "single"),
    history = policyLedger(old)
  const initial = firstHint(history, old)
  const causal = history.active()[0]
  if (!causal) throw new Error("Missing trigger")
  const empty = { namespace: "one", records: [], links: [] }
  expect(history.retractPolicyHint(old, initial)).toBe(true)
  history.discover(empty)
  expect(history.invalidate(causal, old.at)).toBe(false)
  const updated = presentation(1, "single", "positive", "new-")
  history.discover(updated.window, updated.beliefs)
  expect(history.active()).toStrictEqual([causal])
  expect(history.policyHints(updated).hints).toHaveLength(0)
  expect(() => history.retractPolicyHint(old, initial)).toThrow()
  history.discover(empty)
  const forget = (recordId: string) =>
    history.removeRecordProvenance({ recordId, namespace: "one", beliefIds: [] })
  expect(forget("c00")).toStrictEqual([])
  expect(history.policyRetractions()).toHaveLength(1)
  expect(forget("new-e00-1")).toStrictEqual([causal.id])
  expect(history.policyRetractions()).toHaveLength(0)
})

test("causal and policy corrections coexist until their belief is removed", () => {
  const input = presentation(2, "single"),
    history = policyLedger(input)
  const hint = firstHint(history, input)
  const cause = history.active().find((c) => c.id === hint.triggerCausalIds[0])
  if (!cause) throw new Error("Missing trigger")
  expect(history.retractPolicyHint(input, hint)).toBe(true)
  expect(history.invalidate(cause, input.at, "expired")).toBe(true)
  expect(history.retractPolicyHint(input, hint)).toBe(false)
  expect(history.policyRetractions()).toHaveLength(1)
  expect(history.invalidations()).toHaveLength(1)
  expect(history.policyHints(input).hints).toHaveLength(1)
  expect(history.discover(input.window, input.beliefs).patterns).toHaveLength(1)
  expect(
    history.removeRecordProvenance({ namespace: "one", recordId: "other", beliefIds: ["E00"] }),
  ).toStrictEqual([cause.id])
  expect(history.invalidations()).toHaveLength(0)
  expect(history.policyRetractions()).toHaveLength(0)
  expect(history.active()).toHaveLength(1)
})

test("only a matching current audit reference can be withdrawn in the authorized history", () => {
  const input = presentation(2, "single"),
    history = policyLedger(input)
  const target = firstHint(history, input),
    original = history.active()
  const newer = presentation(2, "single", "positive", "", input.at + 1)
  history.discover(newer.window, newer.beliefs)
  expect(history.retractPolicyHint(newer, target)).toBe(false)
  const current = firstHint(history, newer)
  expect(history.retractPolicyHint(newer, { ...current, id: "wrong" })).toBe(false)
  expect(history.retractPolicyHint(newer, { ...current, key: "wrong" })).toBe(false)
  expect(() => history.retractPolicyHint(newer, { ...current, namespace: "other" })).toThrow()
  for (const reason of ["", "   ", "bad\0reason", "\ud800"])
    expect(() => history.retractPolicyHint(newer, current, reason)).toThrow()
  for (const lastUpdated of [NaN, Infinity, -1])
    expect(() => history.retractPolicyHint(newer, { ...current, lastUpdated })).toThrow()
  const invalid = { ...newer, origins: [] }
  expect(() => history.retractPolicyHint(invalid, current)).toThrow()
  const attempt = {
    ...current,
    get id() {
      history.discover({ namespace: "one", records: [], links: [] })
      return current.id
    },
  }
  expect(() => history.retractPolicyHint(newer, attempt)).toThrow()
  expect(() =>
    history.policyHints({
      ...newer,
      get at() {
        history.retractPolicyHint(newer, current)
        return newer.at
      },
    }),
  ).toThrow()
  expect(history.active()).toStrictEqual(original)
  expect(history.policyRetractions()).toHaveLength(0)
  let reads = 0
  const once = {
    ...newer,
    get at() {
      return newer.at + reads++
    },
  }
  expect(history.retractPolicyHint(once, current)).toBe(true)
  expect(reads).toBe(1)
  expect(history.policyRetractions()[0]?.retractedAt).toBe(newer.at)
  expect(history.policyHints(newer).stable).toBe(1)
})
