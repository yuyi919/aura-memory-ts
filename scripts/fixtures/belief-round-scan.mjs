import assert from "node:assert/strict"
import { createInterface } from "node:readline"
import { BeliefRound } from "../../packages/service-memory/dist/index.mjs"
import { f32Hex } from "../../packages/service-memory/tests/float-fixture.ts"

const ids = ["a", "b", "c", "d"]
const edges = ids.flatMap((left, index) => ids.slice(index + 1).map((right) => ({ left, right })))
function round(mask, content, previous) {
  const namespace = "ops"
  const records = ids.map((id, index) => ({
    createdAt: 0,
    record: {
      confidence: 2 ** (index - 3),
      volatility: 0,
      semanticType: "fact",
      supportMass: 0,
      conflictMass: 0,
      row: {
        pinned: false,
        supersededAt: null,
        archiveProtected: false,
        graph: {
          record: { id, namespace, content, tags: ["logs"] },
          level: 1,
          sourceType: "recorded",
          strength: 0.75,
          activationCount: 0,
          connections: [],
          connectionTypes: [],
        },
      },
    },
  }))
  const contradictions = edges.filter((_, index) => mask & (1 << index))
  return new BeliefRound({ at: previous ? 1 : 0, namespace, records, contradictions }, previous)
}
function project({ report, beliefs }) {
  assert.equal(beliefs.length, 1)
  const [{ state, winnerId, score, stability, hypotheses }] = beliefs
  return {
    report: { ...report, churnRate: f32Hex(report.churnRate) },
    winnerIds: hypotheses.find((h) => h.id === winnerId)?.prototypeRecordIds ?? [],
    state,
    score: f32Hex(score),
    stability: f32Hex(stability),
  }
}
let count = 0,
  revisions = 0,
  retainedWinners = 0
for await (const line of createInterface({ input: process.stdin })) {
  const { before, after, content, expected } = JSON.parse(line)
  assert.equal(count++, 64 * before + after)
  const first = round(before, content),
    second = round(after, content, first)
  assert.deepStrictEqual([project(first), project(second)], expected)
  revisions += second.report.revisions
  if (second.beliefs[0].stability === 2) retainedWinners++
}
assert.equal(count, 4096)
console.log({ count, revisions, retainedWinners })
