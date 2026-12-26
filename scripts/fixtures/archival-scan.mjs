import { deepStrictEqual, equal } from "node:assert/strict"
import { readFileSync } from "node:fs"
import { previewMaintenanceArchival } from "../../packages/service-memory/src/maintenance-archival.ts"
import { readF32 } from "../../packages/service-memory/tests/float-fixture.ts"

const lines = readFileSync(0, "utf8").trimEnd().split("\n")
equal(lines.length, 512)
let records = 0,
  archived = 0
for (const [i, line] of lines.entries()) {
  const { name, input, expected } = JSON.parse(line)
  equal(name, String(i))
  for (const {
    row: { graph },
  } of input.records) {
    graph.strength = readF32(graph.strength)
    graph.salience = readF32(graph.salience)
  }
  const got = previewMaintenanceArchival({ ...input, records: input.records.toReversed() })
  equal(got.archived, expected.archived, name)
  deepStrictEqual(got.removedIds, expected.removedIds, name)
  deepStrictEqual(
    got.records,
    input.records.filter((x) => expected.retainedIds.includes(x.row.graph.record.id)),
    name,
  )
  deepStrictEqual(got.missingCompletionIds, [], name)
  records += input.records.length
  archived += got.archived
}
equal(records, 24576)
equal(archived, 6886)
console.log({ cases: lines.length, records, archived })
