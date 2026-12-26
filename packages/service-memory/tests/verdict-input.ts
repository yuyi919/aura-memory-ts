import {
  BeliefRound,
  CausalHistory,
  type PolicyInput,
  type WorldVerdict,
  type WinnerVerdict,
} from "../src/index.ts"
import { readF32 } from "./float-fixture.ts"
type Raw = {
  id: string
  content: string
  tags: string[]
  createdAt: number
  confidence: string
  strength: string
  metadataOutcome: string | null
  causedById: string | null
}
type VerdictInput = { records: Raw[]; causeVerdict: string; effectVerdict: string }

function parseVerdict(x: string): WorldVerdict {
  if (x === "Confirmed" || x === "Refuted" || x === "EvidenceDebt") return x
  throw new TypeError("Bad fixture verdict")
}

export function prepareVerdict(input: VerdictInput) {
  const namespace = "ops",
    at = 1_000_000
  const records = input.records.map(
    ({ id, content, tags, createdAt, strength, metadataOutcome }) => ({
      id,
      namespace,
      content,
      tags,
      createdAt,
      strength: readF32(strength),
      semanticType: "event",
      ...(metadataOutcome === null ? {} : { metadataOutcome }),
    }),
  )
  const links = input.records.flatMap(({ id, causedById }) =>
    causedById === null
      ? []
      : [{ namespace, recordId: id, causedById, connections: [], connectionTypes: [] }],
  )
  const origins = input.records.map(({ id, confidence }) => ({
    id,
    namespace,
    sourceType: "recorded",
    confidence: readF32(confidence),
  }))
  const round = new BeliefRound({
    namespace,
    at,
    contradictions: [],
    records: input.records.map(
      ({ id, createdAt, content, tags, strength, confidence, causedById }) => ({
        createdAt,
        record: {
          semanticType: "event",
          supportMass: 2,
          conflictMass: 0,
          confidence: readF32(confidence),
          volatility: 0,
          row: {
            pinned: false,
            archiveProtected: false,
            supersededAt: null,
            graph: {
              record: { namespace, id, content, tags },
              sourceType: "recorded",
              strength: readF32(strength),
              level: 1,
              activationCount: 0,
              connections: [],
              connectionTypes: [],
              ...(causedById === null ? {} : { causedById }),
            },
          },
        },
      }),
    ),
  })
  const sides = new Map<string, string>()
  const verdicts = round.beliefs.map(({ beliefId, winnerId }, i): WinnerVerdict => {
    if (!winnerId || !round.claims[i]) throw new Error("Expected two winning groups")
    const cause = round.claims[i].tags.includes("deploy")
    sides.set(beliefId, cause ? "cause" : "effect")
    return {
      namespace,
      beliefId,
      winnerId,
      worldVerdict: parseVerdict(cause ? input.causeVerdict : input.effectVerdict),
    }
  })
  const snapshot: PolicyInput = {
    at,
    window: { namespace, records, links },
    origins,
    beliefs: round.beliefs,
    concepts: round.discoverConcepts(verdicts).discovery.candidates,
    verdicts: verdicts.toReversed(),
  }
  const history = new CausalHistory(namespace)
  const discovery = history.discover(snapshot.window, snapshot.beliefs)
  const priors = verdicts.map(({ beliefId }) => ({ namespace, beliefId, volatility: 0 }))
  return { snapshot, history, discovery, priors, sides, verdicts }
}
