import assert from "node:assert/strict"
import { createInterface } from "node:readline"
import { resolveBelief } from "../../packages/service-memory/dist/index.mjs"

const lines = createInterface({ input: process.stdin, crlfDelay: Infinity })
const sizes = [1, 2, 8, 64, 1024, 32768]
const counts = sizes.map(() => 0)
for await (const line of lines) {
  const { name, input, expected } = JSON.parse(line)
  const size = input.group.evidence.length
  assert.equal(name, size + "-" + counts[size]++)
  assert.deepStrictEqual(resolveBelief(input), expected, name)
}
assert.deepStrictEqual(counts, sizes)
console.log("Rust resolution scans by group size", counts)
