import { expect, test } from "vite-plus/test"
import gatesOracle from "../../../fixtures/golden/phase-4/policy-gates.json" with { type: "json" }
import {
  assessPolicyEvidence,
  discoverCausalPatterns,
  resolveBelief,
  type CausalWindow,
  type CausalLinks,
  type PolicyEvidence,
} from "../src/index.ts"
import { f32Hex, readF32 } from "./float-fixture.ts"

for (const { name, input, expected, issue } of gatesOracle.cases) {
  test("Rust public causal-to-policy observation " + issue + " " + name, () => {
    const { mode, ids, secondaryLink, sameTime } = input
    if (mode !== "ExplicitTrusted" && mode !== "StrictRepeatedWindows")
      throw new Error("Unexpected mode")
    const namespace = "one"
    const records = ids.map((id) => {
      const effect = id.startsWith("e")
      return {
        namespace,
        id,
        createdAt: effect && !sameTime ? 800000 : 0,
        content: id,
        strength: 0.5,
        tags: [effect && !sameTime ? "consequence-support" : "same"],
        semanticType: "event",
        ...(effect ? { metadataOutcome: "positive" } : {}),
      }
    })
    const links: CausalLinks[] = records
      .filter((r) => r.id.startsWith("e"))
      .map(({ id }) => ({
        namespace,
        recordId: id,
        causedById: "c" + id.slice(1),
        connections: [],
        connectionTypes: [],
      }))
    if (secondaryLink)
      links.push({
        namespace,
        recordId: "c1",
        connections: [{ id: "e0", weight: 0.5 }],
        connectionTypes: [{ id: "e0", kind: "causal" }],
      })
    const window: CausalWindow = { namespace, records, links }
    const confidence = (id: string) => (secondaryLink && id.startsWith("c") ? 0 : 1)
    const beliefs = (sameTime ? ["C", "E"] : secondaryLink ? ["C"] : []).map((beliefId) => {
      const evidence = records
        .filter((r) => r.id.startsWith(beliefId.toLowerCase()))
        .map(({ id, createdAt }) => ({
          namespace,
          id,
          createdAt,
          confidence: confidence(id),
          supportMass: 0,
          conflictMass: 0,
        }))
      return resolveBelief({
        group: { namespace, beliefId, evidence, at: 800000 },
        contradictions: [],
        opposingIds: [],
        previous: null,
      })
    })
    const found = discoverCausalPatterns(window, beliefs, mode)
    expect(found.extraction.edges).toHaveLength(expected.edges)
    expect(found.patterns).toHaveLength(1)
    const score = found.patterns[0]?.score
    if (!score) throw new Error("Missing policy observation")
    const { evidence, temporalConsistency, outcomeStability } = score
    expect(evidence.signals).toStrictEqual({
      positive: expected.positive,
      negative: expected.negative,
    })
    expect(evidence.explicitSupport).toBe(expected.explicitSupport)
    expect(evidence.effectSignatures).toBe(expected.effectSignatures)
    expect(f32Hex(evidence.normalizedLift)).toBe(expected.liftHex)
    expect(f32Hex(temporalConsistency)).toBe(expected.temporalHex)
    expect(f32Hex(outcomeStability)).toBe(expected.stabilityHex)
    if (expected.edges > 1) expect(f32Hex(evidence.strength)).toBe(expected.strengthHex)
    const basis: PolicyEvidence = {
      causal: evidence,
      temporalConsistency,
      outcomeStability,
      causeConfidence: beliefs[0]?.confidence ?? null,
      effectConfidence: beliefs[1]?.confidence ?? null,
      recordConfidence: Math.fround(ids.reduce((sum, id) => sum + confidence(id), 0) / ids.length),
      evidenceSourceFloor: "recorded",
    }
    const hexOf = (x: number | null) => (x === null ? null : f32Hex(x))
    expect(hexOf(basis.causeConfidence)).toBe(expected.causeHex)
    expect(hexOf(basis.effectConfidence)).toBe(expected.effectHex)
    expect(hexOf(basis.recordConfidence)).toBe(expected.recordHex)
    expect(expected.seeds).toBe(1)
    expect(expected.hints).toBe(1)
    expect(expected.actionKind).toBe("Recommend")
    const result = assessPolicyEvidence(basis, mode)
    if (issue === "UP-055") {
      expect(expected.state).toBe(sameTime ? "Candidate" : "Stable")
      expect(expected.causalState).toBe("Candidate")
      expect(readF32(expected.strengthHex) < Math.fround(0.65)).toBe(true)
      expect(result).toBe(null)
      expect(
        assessPolicyEvidence(
          { ...basis, causal: { ...evidence, strength: readF32(expected.strengthHex) } },
          mode,
        ),
      ).toBe(null)
      return
    }
    expect(issue).toBe("UP-056")
    expect(expected.causeHex).toBe("00000000")
    expect(expected.confidenceHex).toBe("3eaaaaab")
    expect(expected.policyHex).toBe("3f1da39f")
    expect(result?.confidence).toBe(0)
    expect(result?.policyStrength).toBe(readF32("3f084e4a"))
  })
}
