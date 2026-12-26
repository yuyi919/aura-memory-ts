import { expect, test } from "vite-plus/test"
import hintsOracle from "../../../fixtures/golden/phase-4/policy-hints.json" with { type: "json" }
import {
  CausalHistory,
  resolveBelief,
  type CausalEvidenceMode,
  type PolicyInput,
  type CausalLinks,
  type PolicyHint,
} from "../src/index.ts"
import { f32Hex, readF32 } from "./float-fixture.ts"

type HintCase = (typeof hintsOracle.cases)[number]["input"]
function hintMode(mode: string): CausalEvidenceMode {
  if (
    mode === "ExplicitTrusted" ||
    mode === "StrictRepeatedWindows" ||
    mode === "TemporalClusterRecovery"
  )
    return mode
  throw new Error("Unknown fixture mode")
}

function fromOracle(input: HintCase): PolicyInput {
  const namespace = "one"
  const at = Math.max(0, ...input.records.map((r) => r.createdAt))
  const records = input.records.map(
    ({ id, createdAt, tags, content, strengthHex, metadataOutcome }) => ({
      id,
      namespace,
      createdAt,
      tags,
      content,
      semanticType: "event",
      strength: readF32(strengthHex),
      ...(metadataOutcome === null ? {} : { metadataOutcome }),
    }),
  )
  const origins = input.records.map(
    ({ id, sourceType, confidenceHex, claimCertainty, relayedByModel }) => ({
      id,
      namespace,
      sourceType,
      confidence: readF32(confidenceHex),
      relayedByModel,
      ...(claimCertainty === null ? {} : { claimCertainty }),
    }),
  )
  const links: CausalLinks[] = input.records.map(({ id, causedById }) => {
    const extra = input.extraLinks.filter((pair) => pair.causeId === id)
    return {
      namespace,
      recordId: id,
      ...(causedById === null ? {} : { causedById }),
      connections: extra.map((pair) => ({ id: pair.effectId, weight: 0.5 })),
      connectionTypes: extra.map((pair) => ({ id: pair.effectId, kind: "causal" })),
    }
  })
  const beliefs = input.beliefs.map(({ beliefId, recordIds }) => {
    const evidence = recordIds.map((id) => {
      const r = input.records.find((row) => row.id === id)
      if (!r) throw new Error("Unknown fixture evidence")
      return {
        namespace,
        id,
        createdAt: r.createdAt,
        confidence: readF32(r.confidenceHex),
        supportMass: 0,
        conflictMass: 0,
      }
    })
    return resolveBelief({
      group: { namespace, beliefId, at, evidence },
      previous: null,
      contradictions: [],
      opposingIds: [],
    })
  })
  return { at, window: { namespace, records, links }, origins, beliefs, concepts: [] }
}

function hintOutput(
  { lastUpdated, confidence, utilityScore, riskScore, policyStrength, ...rest }: PolicyHint,
  at: number,
) {
  expect(lastUpdated).toBe(at)
  return {
    ...rest,
    confidenceHex: f32Hex(confidence),
    utilityHex: f32Hex(utilityScore),
    riskHex: f32Hex(riskScore),
    policyHex: f32Hex(policyStrength),
  }
}

for (const { name, input, expected } of hintsOracle.cases) {
  test("Rust causal + policy engines " + name, () => {
    const snapshot = fromOracle(input)
    const history = new CausalHistory("one")
    history.discover(snapshot.window, snapshot.beliefs, hintMode(input.mode))
    const { hints, averageStrength, ...report } = history.policyHints(snapshot)
    expect({
      ...report,
      hints: hints.map((h) => hintOutput(h, snapshot.at)),
      averageHex: f32Hex(averageStrength),
    }).toStrictEqual(expected)
  })
}
