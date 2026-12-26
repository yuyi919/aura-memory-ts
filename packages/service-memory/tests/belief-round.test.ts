import { expect, test } from "vite-plus/test"
import rounds from "../../../fixtures/golden/phase-4/belief-round.json" with { type: "json" }
import { BeliefRound, type BeliefResolution, type BeliefEvidenceRecord } from "../src/index.ts"
import { compareUtf8 } from "../src/lexical.ts"
import { f32Hex, readF32 } from "./float-fixture.ts"

type RustStep = (typeof rounds.cases)[number]["input"]["steps"][number]
function recordFromRust(r: RustStep["records"][number]): BeliefEvidenceRecord {
  const {
    createdAt,
    semanticType,
    confidence,
    conflictMass,
    supportMass,
    strength,
    id,
    tags,
    content,
  } = r
  return {
    createdAt,
    record: {
      semanticType,
      confidence: readF32(confidence),
      volatility: 0,
      conflictMass,
      supportMass,
      row: {
        pinned: false,
        archiveProtected: false,
        supersededAt: null,
        graph: {
          level: 1,
          activationCount: 0,
          strength: readF32(strength),
          sourceType: "recorded",
          connections: [],
          connectionTypes: [],
          record: {
            namespace: "ops",
            id,
            tags,
            content,
            ...("validFrom" in r ? { validFrom: r.validFrom } : {}),
            ...("validUntil" in r ? { validUntil: r.validUntil } : {}),
          },
        },
      },
    },
  }
}

function outputOf(b: BeliefResolution) {
  const hypotheses = b.hypotheses
    .map((h) => ({
      recordIds: h.prototypeRecordIds,
      score: f32Hex(h.score),
      confidence: f32Hex(h.confidence),
      supportMass: f32Hex(h.supportMass),
      conflictMass: f32Hex(h.conflictMass),
      recency: f32Hex(h.recency),
      consistency: f32Hex(h.consistency),
    }))
    .sort((a, z) => compareUtf8(a.recordIds[0] ?? "", z.recordIds[0] ?? ""))
  return {
    state: b.state,
    score: f32Hex(b.score),
    confidence: f32Hex(b.confidence),
    supportMass: f32Hex(b.supportMass),
    conflictMass: f32Hex(b.conflictMass),
    stability: f32Hex(b.stability),
    hypotheses,
    winnerIds: b.hypotheses.find((h) => h.id === b.winnerId)?.prototypeRecordIds ?? [],
    recordIds: hypotheses.flatMap((h) => h.recordIds).sort(compareUtf8),
  }
}

for (const { name, input, expected } of rounds.cases) {
  test("Rust maintenance belief history " + name, () => {
    let prior: BeliefRound | undefined
    const steps = input.steps.map(({ at, records, contradictions }) => {
      const rows = records.map(recordFromRust)
      const current: BeliefRound = new BeliefRound(
        {
          namespace: "ops",
          at,
          records: rows.toReversed(),
          contradictions: contradictions.toReversed(),
        },
        prior,
      )
      const replay = new BeliefRound({ namespace: "ops", at, records: rows, contradictions }, prior)
      expect(current.beliefs).toStrictEqual(replay.beliefs)
      expect(current.report).toStrictEqual(replay.report)
      expect(current.claims.map((g) => g.recordIds)).toStrictEqual(
        current.beliefs.map((b) => outputOf(b).recordIds),
      )
      prior = current
      return {
        beliefs: current.beliefs.map(outputOf),
        report: { ...current.report, churnRate: f32Hex(current.report.churnRate) },
      }
    })
    expect({ steps }).toStrictEqual(expected)
  })
}
