import type { BeliefRound, DiscoveryInput, WinnerVerdict } from "../src/index.ts"
import { readF32 } from "./float-fixture.ts"

type Row = {
  id: string
  content: string
  tags: string[]
  createdAt: number
  confidence?: string
  sourceType?: string
  metadataOutcome?: string | null
  causedById: string | null
}

export function discoveryInput(
  records: readonly Row[],
  contradictions: DiscoveryInput["contradictions"] = [],
): DiscoveryInput {
  const namespace = "ops"
  return {
    namespace,
    at: 1_000_000,
    contradictions,
    records: records.map(
      ({ id, content, tags, createdAt, metadataOutcome, confidence, causedById, sourceType }) => ({
        createdAt,
        ...(metadataOutcome == null ? {} : { metadataOutcome }),
        record: {
          semanticType: "event",
          supportMass: 2,
          conflictMass: 0,
          confidence: confidence === undefined ? Math.fround(0.85) : readF32(confidence),
          volatility: 0,
          row: {
            pinned: false,
            archiveProtected: false,
            supersededAt: null,
            graph: {
              record: { namespace, id, content, tags },
              level: 1,
              activationCount: 0,
              sourceType: sourceType ?? "recorded",
              strength: 0.75,
              connections: [],
              connectionTypes: [],
              ...(causedById === null ? {} : { causedById }),
            },
          },
        },
      }),
    ),
  }
}

export function debt(round: BeliefRound): WinnerVerdict[] {
  return round.beliefs.flatMap(({ namespace, beliefId, winnerId }) =>
    winnerId ? [{ namespace, beliefId, winnerId, worldVerdict: "EvidenceDebt" }] : [],
  )
}
