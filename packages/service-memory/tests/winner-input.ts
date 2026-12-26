import {
  BeliefRound,
  type BeliefRoundInput,
  type WinnerVerdict,
  type WorldVerdict,
} from "../src/index.ts"
import { readF32 } from "./float-fixture.ts"

type Source = {
  id: string
  content: string
  confidence: string
  supportMass: number
  tags: string[]
  semanticType?: string
}

export function winnerInput({
  records,
  contradictions = [],
}: {
  records: Source[]
  contradictions?: BeliefRoundInput["contradictions"]
}): BeliefRoundInput {
  return {
    namespace: "ops",
    at: 100,
    contradictions,
    records: records.map(
      ({ id, content, confidence, supportMass, tags, semanticType = "fact" }) => ({
        createdAt: 90,
        record: {
          semanticType,
          confidence: readF32(confidence),
          volatility: 0,
          supportMass,
          conflictMass: 0,
          row: {
            pinned: false,
            archiveProtected: false,
            supersededAt: null,
            graph: {
              level: 1,
              activationCount: 0,
              strength: 0.75,
              sourceType: "recorded",
              connections: [],
              connectionTypes: [],
              record: { namespace: "ops", id, tags, content },
            },
          },
        },
      }),
    ),
  }
}

export function repeatRound(input: BeliefRoundInput, cycles = 2) {
  let round = new BeliefRound(input)
  for (let i = 1; i < cycles; i++) round = new BeliefRound(input, round)
  return round
}

export function decide(
  round: BeliefRound,
  worldVerdict: WorldVerdict = "Confirmed",
): WinnerVerdict[] {
  return round.beliefs.flatMap(({ namespace, beliefId, winnerId }) =>
    winnerId === null ? [] : [{ namespace, beliefId, winnerId, worldVerdict }],
  )
}
