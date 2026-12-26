// @aura-aligned src/neighbor_mass.rs
import neighbor from "../../../fixtures/golden/phase-4/neighbor-mass.json" with { type: "json" }
import { expect, test } from "vite-plus/test"
import { NeighborMassFootprint, neighborMassRoleSimilarity, nodeIdFor } from "../src/index.ts"

const hexWords = (fp: NeighborMassFootprint) =>
  fp.words.map((word) => "0x" + word.toString(16).padStart(16, "0"))
function overlapHex(value: number) {
  const bits = new DataView(new ArrayBuffer(4))
  bits.setFloat32(0, value)
  expect(bits.getFloat32(0)).toBe(value)
  return bits.getUint32(0).toString(16).padStart(8, "0")
}

function checkFootprints(
  left: bigint[],
  right: bigint[],
  expected: (typeof neighbor.cases)[number]["expected"],
) {
  const a = new NeighborMassFootprint(left)
  const b = new NeighborMassFootprint(right)
  expect(hexWords(a)).toStrictEqual(expected.left)
  expect(hexWords(b)).toStrictEqual(expected.right)
  expect(a.popcount()).toBe(expected.leftCount)
  expect(b.popcount()).toBe(expected.rightCount)
  expect(a.intersectionCount(b)).toBe(expected.intersection)
  expect(a.unionCount(b)).toBe(expected.union)
  expect(overlapHex(a.overlap(b))).toBe(expected.overlapHex)
  expect(b.overlap(a)).toBe(a.overlap(b))
  expect(neighborMassRoleSimilarity(left, right)).toBe(a.overlap(b))
}

test("the original 512-bit layout has three salted inputs per neighbor", () => {
  expect(neighbor.widthWords).toBe(8)
  expect(neighbor.hashesPerNeighbor).toBe(3)
  expect(new NeighborMassFootprint([]).words).toHaveLength(neighbor.widthWords)
  expect(new NeighborMassFootprint([0n]).popcount()).toBe(neighbor.hashesPerNeighbor)
})

function fromHex(id: string) {
  if (!/^0x[0-9a-f]{16}$/u.test(id)) throw new Error("Expected an unambiguous u64 literal")
  return BigInt(id)
}
for (const { name, input, expected } of neighbor.cases) {
  test("Rust neighbor mass — " + name, () => {
    checkFootprints(input.left.map(fromHex), input.right.map(fromHex), expected)
  })
}

for (const {
  name,
  input: { kind, count },
  expected,
} of neighbor.series) {
  test("Rust footprint on disjoint neighbors — " + name, () => {
    if (kind !== "sequence" && kind !== "record") throw new Error("Unknown ID series")
    const left = Array.from({ length: count }, (_, i) =>
      kind === "record" ? nodeIdFor("lab-a-" + i) : BigInt(i),
    )
    const right = Array.from({ length: count }, (_, i) =>
      kind === "record" ? nodeIdFor("lab-b-" + i) : BigInt(2000 + i),
    )
    expect(new Set([...left, ...right]).size).toBe(2 * count)
    checkFootprints(left, right, expected)
  })
}
