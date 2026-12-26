import { deepStrictEqual, equal } from "node:assert/strict"
import { readFileSync } from "node:fs"
import { discoverCrossConnections } from "../../packages/service-memory/src/maintenance-connections.ts"

const ids = ["3", "2", "1", "0"]
const lines = readFileSync(0, "utf8").trimEnd().split("\n")
equal(lines.length, 65536)
let paths = 0,
  corrected = 0
for (const [index, line] of lines.entries()) {
  const [mask, messages] = JSON.parse(line)
  equal(mask, index)
  const linked = (a, b) => (mask & (1 << (Number(a) * 4 + Number(b)))) !== 0
  const records = ids.map((id) => ({
    record: { id, namespace: "ops", content: id },
    level: 1,
    sourceType: "recorded",
    strength: 1,
    activationCount: 0,
    connections: ids.filter((b) => linked(id, b)).map((other) => ({ id: other, weight: 1 })),
    connectionTypes: [],
  }))
  const full = discoverCrossConnections({ namespace: "ops", records, limit: 24 })
  const actual = full.map(({ sourceId: a, viaId: b, targetId: c, message }) => {
    const arrow = linked(b, a) ? " ← " : " → "
    equal(message, a + arrow + b + " → " + c + " (indirect connection)")
    if (!linked(b, a)) corrected++
    return a + " ← " + b + " → " + c + " (indirect connection)"
  })
  deepStrictEqual(actual, messages, "ordered paths " + mask)
  paths += full.length
}
equal(paths, 196608)
equal(corrected, 98304)
console.log({ graphs: lines.length, paths, corrected })
