import { expect, test } from "vite-plus/test"
import surfaceSamples from "../../../fixtures/golden/phase-4/policy-surface.json" with { type: "json" }
import type { PolicyHint, SurfacedPolicyHint } from "../src/index.ts"
import { selectPolicyHints } from "../src/policy-surface.ts"
import { readF32, f32Hex } from "./float-fixture.ts"

type CaseRow = (typeof surfaceSamples.cases)[number]["input"]["hints"][number]
function fromHint({
  actionKind,
  state,
  confidenceHex,
  policyHex,
  riskHex,
  ...row
}: CaseRow): PolicyHint {
  if (
    actionKind !== "Prefer" &&
    actionKind !== "Recommend" &&
    actionKind !== "Avoid" &&
    actionKind !== "Warn" &&
    actionKind !== "VerifyFirst"
  )
    throw new Error("Unknown action")
  if (state !== "Stable" && state !== "Candidate" && state !== "Suppressed" && state !== "Rejected")
    throw new Error("Unknown hint state")
  return {
    ...row,
    actionKind,
    state,
    causeRecordIds: ["rec_1"],
    lastUpdated: 0,
    utilityScore: 0.5,
    confidence: readF32(confidenceHex),
    policyStrength: readF32(policyHex),
    riskScore: readF32(riskHex),
  }
}
function viewFields({ policyStrength, confidence, riskScore, ...row }: SurfacedPolicyHint) {
  return {
    ...row,
    policyHex: f32Hex(policyStrength),
    confidenceHex: f32Hex(confidence),
    riskHex: f32Hex(riskScore),
  }
}
for (const { name, input, expected } of surfaceSamples.cases) {
  test("Rust surface_policy_hints_filtered " + name, () => {
    const rows = input.hints.map(fromHint)
    const selected = selectPolicyHints(rows, "one", input.limit ?? undefined)
    expect(selected.map(viewFields)).toStrictEqual(expected)
    expect(selectPolicyHints(rows.toReversed(), "one", input.limit ?? undefined)).toStrictEqual(
      selected,
    )
    if (name === "same-domain-duplicate") expect(selected.map((h) => h.id)).toStrictEqual(["h0"])
    if (name === "same-domain-distinct")
      expect(selected.map((h) => h.id)).toStrictEqual(["h0", "h1", "h2"])
    if (name === "action-names")
      expect(selected.map((h) => h.actionKind).includes("verify")).toBe(true)
  })
}
