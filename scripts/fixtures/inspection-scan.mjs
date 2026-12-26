import assert from "node:assert/strict"
import { createInterface } from "node:readline"
import { inspectBeliefs } from "../../packages/service-memory/dist/index.mjs"

const lines = createInterface({ input: process.stdin, crlfDelay: Infinity })
let cases = 0,
  mismatched = 0
for await (const line of lines) {
  const { name, input, expected } = JSON.parse(line)
  assert.equal(name, Math.floor(cases / 1024) + "-" + (cases % 1024))
  const result = inspectBeliefs(input)
  assert.deepStrictEqual(result.summary, expected.summary, name)
  assert.equal(result.clusters.length, expected.clusters.length, name)
  const keys = new Map(input.beliefs.map((b) => [b.beliefId, b.key]))
  for (const [i, original] of expected.clusters.entries()) {
    const { beliefKeys: raw, ...reference } = original
    const { beliefKeys, ...actual } = result.clusters[i]
    assert.deepStrictEqual(actual, reference, name)
    assert.deepStrictEqual(beliefKeys.toSorted(), raw.toSorted(), name)
    assert.deepStrictEqual(
      beliefKeys,
      actual.beliefIds.map((id) => keys.get(id)),
      name,
    )
    if (raw.some((key, j) => beliefKeys[j] !== key)) mismatched++
  }
  cases++
}
assert.equal(cases, 4096)
assert.ok(mismatched > 0)
console.log({ cases, misorderedRustKeyArrays: mismatched })
