import { deepStrictEqual, equal } from "node:assert/strict"
import { readFileSync } from "node:fs"
import { clusterSdr } from "../../packages/service-memory/src/claim-clusters.ts"

const lines = readFileSync(0, "utf8").trimEnd().split("\n")
equal(lines.length, 129)
let records = 0,
  groups = 0
for (const [i, line] of lines.entries()) {
  const [vectors, expected] = JSON.parse(line)
  const result = clusterSdr(vectors.map((v) => Uint16Array.from(v))).filter(
    (group) => group.length > 1,
  )
  deepStrictEqual(result, expected, "SDR components " + i)
  records += vectors.length
  groups += result.length
  if (i === 128) deepStrictEqual(expected, [[0, 4096, 8192, 8299, 8300]])
}
console.log({ cases: lines.length, records, groups })
