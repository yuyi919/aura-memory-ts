import { deepStrictEqual, equal } from "node:assert/strict"
import { readFileSync } from "node:fs"
import { assessPolicyEvidence } from "../../packages/service-memory/src/policy-evidence.ts"
import { f32Hex, readF32 } from "../../packages/service-memory/tests/float-fixture.ts"

const { cases } = JSON.parse(readFileSync(0, "utf8"))
equal(cases.length, 12288)
const totals = new Map()
for (const [i, { name, input: r, expected }] of cases.entries()) {
  equal(name, "scan-" + i)
  const row = assessPolicyEvidence({
    causal: {
      explicitSupport: 2,
      temporalSupport: 0,
      temporalWindows: 0,
      competingSupport: 0,
      competingOutcomes: 0,
      effectSignatures: 1,
      normalizedLift: 0.5,
      strength: readF32(r.strengthHex),
      signals: { positive: r.positive, negative: r.negative },
    },
    temporalConsistency: readF32(r.temporalHex),
    outcomeStability: readF32(r.stabilityHex),
    causeConfidence: readF32(r.causeHex),
    effectConfidence: readF32(r.effectHex),
    recordConfidence: 0.5,
    evidenceSourceFloor: "recorded",
  })
  deepStrictEqual(
    row && {
      state: row.state,
      actionKind: row.actionKind,
      confidenceHex: f32Hex(row.confidence),
      riskHex: f32Hex(row.riskScore),
      utilityHex: f32Hex(row.utilityScore),
      policyHex: f32Hex(row.policyStrength),
    },
    expected,
    name,
  )
  const status = row?.state ?? "absent"
  totals.set(status, (totals.get(status) ?? 0) + 1)
}
console.log(Object.fromEntries(totals))
