// Pipe the output of the pinned semantic-paths --scan example into this script.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { ConceptHierarchy } from "../../packages/service-memory/dist/index.mjs"
import reference from "../../fixtures/golden/phase-4/semantic-hierarchy.json" with { type: "json" }

const hierarchy = new ConceptHierarchy()
const direct = new Map(reference.entries.map((row) => [row.word, row]))
const observed = new Set()
let changed = 0
let repeated = 0
let omitted = 0
for (const line of readFileSync(0, "utf8").trimEnd().split(/\r?\n/u)) {
  const { depth, down, root, result } = JSON.parse(line)
  assert.ok(
    typeof down === "boolean" &&
      Number.isInteger(depth) &&
      depth >= 0 &&
      depth <= 6 &&
      direct.has(root),
  )
  observed.add(JSON.stringify([root, depth, down]))
  const actual = down ? hierarchy.getDescendants(root, depth) : hierarchy.getAncestors(root, depth)
  const reachable = new Set([root])
  for (let step = 0; step < depth; step++) {
    const previous = [...reachable]
    for (const word of previous)
      for (const next of direct.get(word)[down ? "children" : "parents"]) reachable.add(next)
  }
  reachable.delete(root)
  assert.deepEqual(new Set(actual), reachable)
  assert.equal(actual.length, reachable.size)
  const prefix = [...new Set(result)]
  assert.deepEqual(actual.slice(0, prefix.length), prefix)
  if (actual.length !== result.length || prefix.length !== result.length) changed++
  repeated += result.length - prefix.length
  omitted += actual.length - prefix.length
}
assert.equal(observed.size, 120 * 7 * 2)
assert.deepEqual([changed, repeated, omitted], [32, 33, 13])
console.log({
  queries: observed.size,
  unchanged: observed.size - changed,
  changed,
  repeated,
  omitted,
})
