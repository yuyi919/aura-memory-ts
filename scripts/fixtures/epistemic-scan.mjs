import { deepStrictEqual, equal } from "node:assert/strict"
import { readFileSync } from "node:fs"
import { reviewEpistemicSignals } from "../../packages/service-memory/src/epistemic.ts"
import { readF32, f32Hex } from "../../packages/service-memory/tests/float-fixture.ts"

const lines = readFileSync(0, "utf8").trimEnd().split("\n")
equal(lines.length, 96)
let count = 0
for (const [i, line] of lines.entries()) {
  const { name, input, expected } = JSON.parse(line)
  equal(name, "graph-" + i)
  equal(expected.length, 2)
  const { namespace } = input
  let records = input.records.map(
    ({
      id,
      tags,
      semanticType,
      level,
      activationCount,
      strength,
      confidence,
      volatility,
      supportMass,
      conflictMass,
      connectionTypes,
      connections,
    }) => ({
      row: {
        graph: {
          record: { id, content: id, namespace, tags },
          sourceType: "recorded",
          level,
          activationCount,
          strength: readF32(strength),
          connections: connections.map((c) => ({ id: c.id, weight: readF32(c.weight) })),
          connectionTypes,
        },
        pinned: false,
        archiveProtected: false,
        supersededAt: null,
      },
      semanticType,
      supportMass,
      conflictMass,
      confidence: readF32(confidence),
      volatility: readF32(volatility),
    }),
  )
  for (const step of expected) {
    const result = reviewEpistemicSignals({ namespace, records: records.toReversed() })
    deepStrictEqual(result.report, step.report, name)
    equal(result.records.length, records.length)
    records = records.map((row, j) => {
      const { health, volatility, id, supportMass, conflictMass } = result.records[j]
      equal(id, row.row.graph.record.id)
      deepStrictEqual(
        { health: f32Hex(health), volatility: f32Hex(volatility), id, supportMass, conflictMass },
        step.records[j],
        name,
      )
      count++
      return { ...row, supportMass, conflictMass, volatility }
    })
  }
}
equal(count, 19642)
console.log("verified", lines.length, "epistemic graphs,", count, "signal rows")
