import { resolveBelief, type MemoryRecord, type BeliefResolution } from "../src/index.ts"
import { readF32 } from "./float-fixture.ts"
export function beliefPage(
  rows: readonly { id: string; content: string; score: string; role: string }[],
  namespace = "observatory",
) {
  const at = 500
  const records: MemoryRecord[] = []
  const beliefs: BeliefResolution[] = []
  const hits = rows.map(({ id, content, score, role }) => {
    const record = { namespace, id, content }
    records.push(record)
    if (role !== "none") {
      const beliefId = "belief-" + id
      const other = "other-" + id
      const evidenceRow = (key: string, confidence: number) => ({
        id: key,
        namespace,
        confidence,
        createdAt: 1,
        supportMass: 1,
        conflictMass: 0,
      })
      const evidence = [evidenceRow(id, role === "loser" ? 0.2 : 0.9)]
      const contradictions = []
      if (role !== "singleton") {
        records.push({ namespace, id: other, content: "Competing observation" })
        evidence.push(evidenceRow(other, role === "winner" ? 0.2 : 0.9))
        contradictions.push({ left: id, right: other })
      }
      const result = resolveBelief({
        group: { namespace, beliefId, at, evidence },
        contradictions,
        previous: null,
        opposingIds: [],
      })
      const winner = result.hypotheses.find((h) => h.id === result.winnerId)
      const actual =
        result.state === "resolved"
          ? winner?.prototypeRecordIds.includes(id)
            ? "winner"
            : "loser"
          : result.state
      if (actual !== role) throw new Error("Different role on " + id + " " + actual + " vs " + role)
      beliefs.push(result)
    }
    return { record, score: readF32(score) }
  })
  return { hits, evidence: { namespace, at, records, beliefs } }
}
