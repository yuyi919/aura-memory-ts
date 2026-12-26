import { expect, test } from "vite-plus/test"
import pressure from "../../../fixtures/golden/phase-4/claim-pressure.json" with { type: "json" }
import { groupMaintenanceClaims } from "../src/index.ts"
import { clusterSdr } from "../src/claim-clusters.ts"
import { SdrEncoder, tanimoto } from "../src/sdr.ts"
import { maintenanceRow, withGraph } from "./post-input.ts"

for (const { input, expected } of [...pressure.cases, ...pressure.observations]) {
  const { n, prefix, alternate } = input
  test(
    "Rust claim components and shared bit pairs " +
      n +
      " prefix " +
      prefix +
      " alternate " +
      alternate,
    () => {
      const sdr = new SdrEncoder()
      const degrees = new Uint32Array(65536)
      let visits = 0
      const records = Array.from({ length: n }, (_, i) => {
        const id = String(i).padStart(6, "0")
        const content =
          i < prefix
            ? String.fromCharCode(65 + i).repeat(12)
            : (alternate && i % 2 ? "航海仪器观测记录 " : "Pilot records ") + id
        for (const bit of sdr.encode(content, false)) {
          const count = degrees[bit] ?? 0
          visits += count
          degrees[bit] = count + 1
        }
        return withGraph(maintenanceRow(id, content), (g) => ({
          ...g,
          record: { ...g.record, tags: ["topic"] },
        })).evidence.record
      })
      expect(visits).toBe(expected.sharedBitPairs)
      const args = { namespace: "ops", at: 100, records }
      const groups = groupMaintenanceClaims(args)
      expect(groups.map((group) => group.recordIds.map(Number))).toStrictEqual(expected.groups)
      expect(groupMaintenanceClaims({ ...args, records: records.reverse() })).toStrictEqual(groups)
    },
  )
}

test("An excessive shared-bit scan fails before returning incomplete components", () => {
  const bits = Array.from({ length: 3200 }, (_, i) =>
    Uint16Array.from({ length: 20 }, (_, j) => (j < 5 ? j : i * 15 + j)),
  )
  const first = bits[0],
    last = bits.at(-1)
  if (!first || !last) throw new Error("Expected distinct endpoints")
  expect(tanimoto(first, last)).toBe(Math.fround(5 / 35))
  expect(() => clusterSdr(bits)).toThrow(RangeError)
  expect(clusterSdr(bits.slice(0, 32))).toHaveLength(32)
})

test("An earlier singleton still takes part in a late bridge", () => {
  const rows = Array.from({ length: 32 }, (_, i) => Uint16Array.of(i))
  rows.push(Uint16Array.of(0, 1), Uint16Array.of(0, 31), Uint16Array.of(1, 12))
  expect(clusterSdr(rows).filter((group) => group.length > 1)).toStrictEqual([
    [0, 1, 12, 31, 32, 33, 34],
  ])
})

test("Nine alternating families stay within the posting budget", () => {
  const bits = Array.from({ length: 9 * 608 }, (_, i) => {
    const family = i % 9
    return Uint16Array.from({ length: 64 }, (_, j) => (j === 63 ? 1000 + i : family * 64 + j))
  })
  const expected = Array.from({ length: 9 }, (_, family) =>
    Array.from({ length: 608 }, (_, k) => k * 9 + family),
  )
  expect(clusterSdr(bits)).toStrictEqual(expected)
})
test("A large common prefix below the exact threshold cannot consume a normal single batch", () => {
  const bits = Array.from({ length: 1024 }, (_, i) =>
    Uint16Array.from({ length: 240 }, (_, j) =>
      j < 60 ? j : 60 + (j - 60) * 257 + ((i + j * Math.floor(i / 257)) % 257),
    ),
  )
  expect(clusterSdr(bits)).toHaveLength(1024)
})

for (const [index, { input, expected }] of pressure.bridges.entries()) {
  test("Rust cross-block bridge with split seed votes " + index, () => {
    const vectors = [
      ...input.before,
      ...Array.from({ length: input.gap }, (_, i) => [64 + i]),
      ...input.after,
    ].map((v) => Uint16Array.from(v))
    const first = vectors[1],
      late = vectors.at(-2)
    if (!first || !late) throw new Error("Missing bridge")
    expect(tanimoto(first, late)).toBe(Math.fround(3 / (20 + index)))
    expect(clusterSdr(vectors).filter((group) => group.length > 1)).toStrictEqual(expected.groups)
  })
}
