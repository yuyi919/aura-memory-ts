import { expect, test } from "vite-plus/test"
import policyView from "../../../fixtures/golden/phase-4/policy-presentation.json" with { type: "json" }
import {
  CausalHistory,
  resolveBelief,
  type PolicyInput,
  type PolicyOrigin,
  type CausalRecord,
  type CausalLinks,
  type SurfacedPolicyHint,
} from "../src/index.ts"
import { f32Hex } from "./float-fixture.ts"

function domainTag(layout: string, i: number, suffix: string): string {
  switch (layout) {
    case "single":
    case "identical":
      return "deploy"
    case "long":
      return "🔧".repeat(220) + i
    case "distinct":
      return "d" + suffix
    case "batches":
      return "d" + Math.floor(i / 4)
    case "full":
      return i < 4 ? "part' in domain [d" : "d"
    default:
      throw new Error("Unknown presentation layout")
  }
}

function presentation(count: number, layout: string): PolicyInput {
  const at = 800000,
    namespace = "one"
  const records: CausalRecord[] = [],
    links: CausalLinks[] = [],
    origins: PolicyOrigin[] = []
  const beliefs = Array.from({ length: count }, (_, i) => {
    const suffix = String(i).padStart(2, "0")
    const tag = domainTag(layout, i, suffix)
    const cause = "c" + suffix
    const effects = ["e" + suffix + "-0", "e" + suffix + "-1"]
    function endpoint(beliefId: string, ids: string[], effect: boolean) {
      const evidence = ids.map((id) => {
        const createdAt = effect ? at : 0
        const text =
          layout === "full" && i === 4
            ? "inspect 03' in domain [part"
            : layout === "long" || layout === "identical"
              ? "inspect"
              : "inspect " + suffix
        records.push({
          id,
          namespace,
          createdAt,
          content: effect ? "observed" : text,
          semanticType: "event",
          strength: 0.5,
          tags: [effect ? "outcome" : tag],
          ...(effect ? { metadataOutcome: layout === "long" ? "negative" : "positive" } : {}),
        })
        origins.push({
          id,
          namespace,
          sourceType: !effect && layout === "long" ? "generated" : "recorded",
          confidence: 1,
        })
        if (effect)
          links.push({
            recordId: id,
            namespace,
            causedById: cause,
            connections: [],
            connectionTypes: [],
          })
        return { id, namespace, createdAt, confidence: 1, supportMass: 0, conflictMass: 0 }
      })
      return resolveBelief({
        group: { namespace, beliefId, at, evidence },
        contradictions: [],
        opposingIds: [],
        previous: null,
      })
    }
    return [endpoint("C" + suffix, [cause], false), endpoint("E" + suffix, effects, true)]
  }).flat()
  return { at, window: { namespace, records, links }, origins, beliefs, concepts: [] }
}

function projectView(h: SurfacedPolicyHint) {
  expect(h.namespace).toBe("one")
  expect(h.triggerConceptIds).toHaveLength(0)
  return {
    id: h.id,
    domain: h.domain,
    recommendation: h.recommendation,
    actionKind: h.actionKind,
    state: h.state,
    floor: h.evidenceSourceFloor,
    untrusted: h.untrustedEvidence,
    supporting: h.supportingRecordIds,
    causal: h.triggerCausalIds,
    beliefs: h.triggerBeliefIds,
    confidenceHex: f32Hex(h.confidence),
    riskHex: f32Hex(h.riskScore),
    policyHex: f32Hex(h.policyStrength),
  }
}

function policyLedger(input: PolicyInput) {
  const ledger = new CausalHistory(input.window.namespace)
  ledger.discover(input.window, input.beliefs)
  return ledger
}

for (const {
  name,
  input: { layout, count, limit },
  expected,
} of policyView.cases) {
  test("Rust evidence to bounded policy " + name, () => {
    const input = presentation(count, layout),
      ledger = policyLedger(input)
    const unique = new Set(ledger.policyHints(input).hints.map((h) => h.recommendation)).size
    const hints = ledger.surfacePolicyHints(input, limit ?? undefined).map(projectView)
    expect({ unique, hints }).toStrictEqual(expected)
    if (name === "domain-ceiling") expect(hints).toHaveLength(3)
    if (name === "two-ceilings") expect(hints).toHaveLength(10)
  })
}

for (const {
  issue,
  input: { layout, count },
  expected,
} of policyView.observations) {
  test("a displayed policy keeps distinct visible evidence " + issue, () => {
    const input = presentation(count, layout),
      ledger = policyLedger(input)
    if (issue === "UP-063") {
      expect(expected.unique).toBe(4)
      expect(expected.hints).toHaveLength(3)
      const raw = ledger.policyHints(input).hints
      expect(raw).toHaveLength(5)
      expect(raw[3]?.recommendation).toBe(raw[4]?.recommendation)
      const actual = ledger.surfacePolicyHints(input)
      expect(actual.slice(0, 3).map(projectView)).toStrictEqual(expected.hints)
      expect(actual).toHaveLength(4)
      expect(actual[3]?.domain).toBe("d")
      expect(actual[3]?.id).toBe(raw[4]?.id)
      return
    }
    expect(issue).toBe("UP-062")
    expect(expected.unique).toBe(2)
    expect(expected.hints).toHaveLength(2)
    expect(new Set(expected.hints.map((h) => h.recommendation)).size).toBe(1)
    expect(
      expected.hints.every(
        (h) =>
          Array.from(h.recommendation).length === 203 && !h.recommendation.includes("risk signals"),
      ),
    ).toBe(true)
    const audit = ledger.policyHints(input)
    const hints = ledger.surfacePolicyHints(input).map(projectView)
    expect(hints).toHaveLength(2)
    expect(new Set(hints.map((h) => h.recommendation)).size).toBe(2)
    for (const [i, hint] of hints.entries()) {
      expect({ ...hint, recommendation: expected.hints[i]?.recommendation }).toStrictEqual(
        expected.hints[i],
      )
      expect(Array.from(hint.recommendation).length).toBe(200)
      expect(
        hint.recommendation.endsWith("has shown risk signals — check before proceeding."),
      ).toBe(true)
      expect(hint.recommendation.includes("...")).toBe(true)
      expect(audit.hints[i]?.recommendation.includes(hint.domain)).toBe(true)
    }
  })
}

test("public limits are bounded and empty output cannot bypass scope checks", () => {
  const input = presentation(16, "batches")
  const ledger = policyLedger(input)
  for (const limit of [-1, 0.5, NaN, Infinity, 2 ** 53])
    expect(() => ledger.surfacePolicyHints(input, limit)).toThrow()
  const all = ledger.surfacePolicyHints(input)
  expect(all).toHaveLength(10)
  expect(ledger.surfacePolicyHints(input, Number.MAX_SAFE_INTEGER)).toStrictEqual(all)
  expect(ledger.surfacePolicyHints(input, 1)).toStrictEqual(all.slice(0, 1))
  expect(ledger.surfacePolicyHints(input, 0)).toStrictEqual([])
  expect(() => new CausalHistory("another").surfacePolicyHints(input, 0)).toThrow()
  const injected = { ...input, hints: ledger.policyHints(input).hints }
  expect(() => ledger.surfacePolicyHints(injected)).toThrow()
  expect(() => ledger.surfacePolicyHints({ ...input, origins: input.origins.slice(1) })).toThrow()
})

test("a withdrawn suggestion leaves its slot for the next eligible record and cannot be injected back", () => {
  const input = presentation(6, "single")
  const ledger = policyLedger(input)
  const before = ledger.surfacePolicyHints(input)
  const raw = ledger.policyHints(input)
  const first = before[0]
  if (!first) throw new Error("Missing policy suggestion")
  const target = ledger.active().find((row) => first.triggerCausalIds.includes(row.id))
  if (!target) throw new Error("Missing causal source")
  const beforeInput = JSON.stringify(input)
  expect(ledger.retract(target, input.at)).toBe(true)
  const snapshot = ledger.invalidations()
  const after = ledger.surfacePolicyHints(input)
  expect(after.map((row) => row.id)).toStrictEqual(raw.hints.slice(1, 4).map((row) => row.id))
  expect(after.every((row) => row.id !== first.id)).toBe(true)
  expect(ledger.invalidations()).toStrictEqual(snapshot)
  expect(JSON.stringify(input)).toBe(beforeInput)
  Reflect.set(first.supportingRecordIds, 0, "fake")
  const current = after[0]
  if (!current) throw new Error("Missing successor")
  Reflect.set(current.triggerBeliefIds, 0, "fake")
  expect(ledger.surfacePolicyHints(input)[0]).toStrictEqual(before[1])
})

test("surface is recalculated from active evidence and ignores overridden audit output", () => {
  const input = presentation(1, "single")
  const ledger = policyLedger(input)
  const audit = ledger.policyHints(input)
  const target = ledger.active()[0]
  if (!target) throw new Error("Nothing to retract")
  ledger.invalidate(target, input.at)
  Object.defineProperty(ledger, "policyHints", { value: () => audit })
  expect(ledger.surfacePolicyHints(input)).toHaveLength(0)
})

test("trusted and untrusted hints cannot escape the surface contract", () => {
  const input = presentation(1, "single")
  const claims = input.origins.map((o) => ({ ...o, sourceType: "new-label" }))
  const current = { ...input, origins: claims }
  const ledger = policyLedger(current)
  const row = ledger.surfacePolicyHints(current)[0]
  if (!row) throw new Error("Expected verification")
  expect(row.actionKind).toBe("verify")
  expect(row.untrustedEvidence).toBe(true)
  expect(row.riskScore).toBe(0)
  expect(row.recommendation.endsWith("check the sources before proceeding.")).toBe(true)
  for (const key of ["key", "causeRecordIds", "utilityScore", "lastUpdated"])
    expect(key in row).toBe(false)
  const noDomain = {
    ...input,
    window: { ...input.window, records: input.window.records.map((r) => ({ ...r, tags: [] })) },
  }
  expect(policyLedger(noDomain).surfacePolicyHints(noDomain)).toHaveLength(0)
})

test("long untrusted evidence preserves opaque Unicode boundaries and distinct raw scopes", () => {
  const input = presentation(2, "long")
  const records = input.window.records.map((row) => ({
    ...row,
    content: "𐀀".repeat(81),
    tags: ["𐀀".repeat(40) + row.id + "𐀀".repeat(50)],
    metadataOutcome: "positive",
  }))
  const current = {
    ...input,
    window: {
      ...input.window,
      records: records.map((row) => (row.id.startsWith("e") ? { ...row, tags: ["outcome"] } : row)),
    },
  }
  const ledger = policyLedger(current)
  const audit = ledger.policyHints(current)
  expect(audit.hints).toHaveLength(2)
  const visible = ledger.surfacePolicyHints(current)
  expect(visible).toHaveLength(1)
  expect(visible[0]?.id).toBe(audit.hints[0]?.id)
  const line = visible[0]?.recommendation ?? ""
  expect(Array.from(line).length).toBe(200)
  expect(line.includes("𐀀".repeat(80) + "...")).toBe(true)
  expect(line.endsWith("check the sources before proceeding.")).toBe(true)
  expect(/[\ud800-\udfff]/u.test(line)).toBe(false)
})

test("suppressed directions never reach the displayed list", () => {
  const input = presentation(2, "single")
  const links = input.window.links.map((link) => ({ ...link, causedById: "c00" }))
  const records = input.window.records.map((row) =>
    row.id.startsWith("e01") ? { ...row, metadataOutcome: "negative" } : row,
  )
  const current = { ...input, window: { ...input.window, records, links } }
  const ledger = new CausalHistory("one")
  ledger.discover(current.window, current.beliefs, "ExplicitTrusted")
  expect(ledger.policyHints(current).suppressed).toBe(1)
  const visible = ledger.surfacePolicyHints(current)
  expect(visible.map((h) => h.actionKind)).toStrictEqual(["avoid"])
})
