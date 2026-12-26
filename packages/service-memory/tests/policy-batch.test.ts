import { expect, test } from "vite-plus/test"
import samples from "../../../fixtures/golden/phase-4/policy-batch.json" with { type: "json" }
import { CausalHistory, type PolicyReference } from "../src/index.ts"
import { presentation, policyLedger } from "./policy-scenario.ts"

function request(target: PolicyReference) {
  return { target, reason: "withdraw " + target.id }
}

for (const {
  input: { count, kind, ops },
  expected,
} of samples.cases) {
  test("Rust policy batch " + kind + " " + count, () => {
    const input = presentation(count, "single", kind)
    const history = policyLedger(input)
    const active = history.active()
    const initial = history.policyHints(input).hints
    const requests = ops.map((i) => {
      const target = initial[i]
      if (!target) throw new Error("Missing policy")
      return request(target)
    })
    let reads = 0
    expect(
      history.retractPolicyHints(
        {
          ...input,
          get at() {
            return input.at + reads++
          },
        },
        requests,
      ),
    ).toBe(true)
    expect(reads).toBe(1)
    expect(requests.map(({ target }) => target.id)).toStrictEqual(expected.removed)
    expect(history.policyRetractions().map((r) => r.id)).toStrictEqual(
      initial.filter((h) => expected.removed.includes(h.id)).map((h) => h.id),
    )
    const hints = history
      .policyHints(input)
      .hints.map(({ id, key, actionKind, state, triggerCausalIds }) => ({
        id,
        key,
        actionKind,
        state,
        causalId: triggerCausalIds[0],
      }))
    const surfaced = history.surfacePolicyHints(input).map((h) => h.id)
    expect({ hints, surfaced }).toStrictEqual(expected.after)
    expect(history.active()).toStrictEqual(active)
    expect(history.invalidations()).toStrictEqual([])
    expect(history.retractPolicyHints(input, requests)).toBe(false)
    expect(history.policyRetractions()).toHaveLength(requests.length)
  })
}

test("a rejected tail never publishes the valid prefix or replaces earlier reasons", () => {
  const input = presentation(4, "single")
  const history = policyLedger(input)
  const [a, b, c] = history.policyHints(input).hints
  if (!a || !b || !c) throw new Error("Missing policy")
  expect(history.retractPolicyHint(input, a, "original")).toBe(true)
  const saved = history.policyRetractions()
  const before = history.policyHints(input)
  const check = () => {
    expect(history.policyRetractions()).toStrictEqual(saved)
    expect(history.policyHints(input)).toStrictEqual(before)
  }
  for (const invalid of [
    a,
    b,
    { ...c, id: "unknown" },
    { ...c, key: "wrong" },
    { ...c, lastUpdated: c.lastUpdated + 1 },
  ]) {
    expect(history.retractPolicyHints(input, [request(b), request(invalid)])).toBe(false)
    check()
  }
  let getterCalls = 0
  const access = {
    ...c,
    get id() {
      getterCalls++
      return c.id
    },
  }
  for (const invalid of [
    request({ ...c, namespace: "other" }),
    request({ ...c, lastUpdated: NaN }),
    { target: c, reason: "bad\0reason" },
    { target: access, reason: "accessor" },
    { target: c, reason: " " },
  ]) {
    expect(() => history.retractPolicyHints(input, [request(b), invalid])).toThrow()
    check()
  }
  expect(getterCalls).toBe(0)
  const sparse = [request(b)]
  sparse.length = 2
  expect(() => history.retractPolicyHints(input, sparse)).toThrow()
  expect(() =>
    history.retractPolicyHints({ ...input, origins: [] }, [request(b), request(c)]),
  ).toThrow()
  expect(() =>
    history.retractPolicyHints(
      {
        ...input,
        get at() {
          history.retractPolicyHint(input, b)
          return input.at
        },
      },
      [request(b), request(c)],
    ),
  ).toThrow()
  check()
  expect(history.retractPolicyHints(input, [])).toBe(true)
  check()
  expect(history.retractPolicyHints(input, [request(c), request(b)])).toBe(true)
  expect(history.policyRetractions().map((h) => h.reason)).toStrictEqual([
    "original",
    request(b).reason,
    request(c).reason,
  ])
  expect(history.policyHints(input).hints).toHaveLength(1)
})

test("a failed batch cannot change an existing action map for the same cause", () => {
  const input = presentation(2, "single")
  const history = policyLedger(input)
  const [previous, surviving] = history.policyHints(input).hints
  if (!previous || !surviving) throw new Error("Missing policy")
  expect(history.retractPolicyHint(input, previous)).toBe(true)
  const changed = presentation(2, "single", "negative")
  history.discover(changed.window, changed.beliefs)
  const [next, other] = history.policyHints(changed).hints
  if (!next || !other) throw new Error("Missing negative policy")
  expect(next.triggerCausalIds).toStrictEqual(previous.triggerCausalIds)
  expect(
    history.retractPolicyHints(changed, [request(next), request({ ...other, key: "invalid" })]),
  ).toBe(false)
  expect(history.policyRetractions().map((h) => h.id)).toStrictEqual([previous.id])
  expect(history.policyHints(changed).hints).toStrictEqual([next, other])
  expect(history.retractPolicyHints(changed, [request(next), request(other)])).toBe(true)
  expect(history.policyRetractions()).toHaveLength(3)
  history.discover(input.window, input.beliefs)
  expect(history.policyHints(input).hints.map((h) => h.id)).toStrictEqual([surviving.id])
  expect(history.policyHints(input).hints.some((h) => h.id === previous.id)).toBe(false)
})

test("withdrawing a caution in a batch cannot surface a suppressed positive", () => {
  const base = presentation(3, "single")
  const links = base.window.links.map((link) =>
    link.recordId.startsWith("e01") ? { ...link, causedById: "c00" } : link,
  )
  const records = base.window.records.map((row) =>
    row.id.startsWith("e01") ? { ...row, metadataOutcome: "negative" } : row,
  )
  const input = { ...base, window: { ...base.window, records, links } }
  const history = new CausalHistory("one")
  history.discover(input.window, input.beliefs, "ExplicitTrusted")
  const { hints } = history.policyHints(input)
  const suppressed = hints.find((h) => h.state === "Suppressed")
  if (!suppressed) throw new Error("Missing suppressed policy")
  const requests = hints.filter((h) => h !== suppressed).map(request)
  expect(requests).toHaveLength(2)
  expect(history.retractPolicyHints(input, requests)).toBe(true)
  expect(history.policyHints(input).hints).toStrictEqual([suppressed])
  expect(history.surfacePolicyHints(input)).toStrictEqual([])
})
