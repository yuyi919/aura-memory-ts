import {
  assessCausalEvidence,
  type PolicyActionKind,
  type PolicyHint,
  type CausalPattern,
  type ConceptCandidate,
} from "../src/index.ts"

export function signalSources({ namespace, at }: { namespace: string; at: number }) {
  function conceptRow(
    id: string,
    strength: number,
    recordIds: readonly string[],
    state: ConceptCandidate["state"] = "stable",
  ): ConceptCandidate {
    return {
      namespace,
      id,
      key: namespace + ":fact:" + id,
      semanticType: "fact",
      beliefIds: ["a", "b"],
      recordIds,
      unverifiedBeliefIds: [],
      tags: [],
      coreTerms: ["core"],
      shellTerms: [],
      supportMass: 1,
      confidence: 0.8,
      stability: 3,
      cohesion: 1,
      abstractionScore: strength,
      state,
    }
  }
  function signalPattern(
    id: string,
    strength: number,
    causeRecordIds: readonly string[],
    effectRecordIds: readonly string[],
  ): CausalPattern {
    const evidence = {
      explicitSupport: Math.max(2, causeRecordIds.length, effectRecordIds.length),
      temporalSupport: 0,
      temporalWindows: 0,
      competingSupport: 0,
      competingOutcomes: 0,
      effectSignatures: 1,
      signals: { positive: 0, negative: 0 },
      normalizedLift: 0.8,
      strength,
    }
    return {
      id,
      key: namespace + ":causal:" + id,
      namespace,
      causeBeliefId: null,
      effectBeliefId: null,
      causeRecordIds,
      effectRecordIds,
      score: {
        evidence,
        assessment: assessCausalEvidence(evidence),
        temporalConsistency: 0.9,
        outcomeStability: 0.85,
      },
    }
  }
  function signalHint(
    id: string,
    actionKind: PolicyActionKind,
    causeRecordIds: readonly string[],
    supportingRecordIds: readonly string[],
    state: PolicyHint["state"] = "Stable",
    policyStrength = Math.fround(0.82),
  ): PolicyHint {
    return {
      namespace,
      id,
      key: namespace + ":hint:" + id,
      domain: "deploy",
      actionKind,
      recommendation: "example",
      causeRecordIds,
      supportingRecordIds,
      triggerCausalIds: ["c-" + id],
      triggerConceptIds: [],
      triggerBeliefIds: [],
      confidence: 0.8,
      utilityScore: 0.6,
      riskScore: 0.7,
      policyStrength,
      state,
      lastUpdated: at,
      evidenceSourceFloor: "recorded",
    }
  }

  return { conceptRow, signalHint, signalPattern }
}
