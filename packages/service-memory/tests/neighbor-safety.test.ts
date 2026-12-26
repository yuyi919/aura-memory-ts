import { expect, test } from "vite-plus/test"
import { NeighborMassFootprint, neighborMassRoleSimilarity } from "../src/index.ts"

test("even full bit overlap is not evidence of shared node IDs", () => {
  const a = Array.from({ length: 500 }, (_, i) => BigInt(i))
  const b = Array.from({ length: 500 }, (_, i) => BigInt(2000 + i))
  expect(new Set([...a, ...b]).size).toBe(1000)
  const x = new NeighborMassFootprint(a)
  const y = new NeighborMassFootprint(b)
  expect(x.intersectionCount(y)).toBe(512)
  expect(x.overlap(y)).toBe(1)
  expect(neighborMassRoleSimilarity([], [])).toBe(0)
})

test("input and returned words are independent snapshots, even for the maximum u64", () => {
  const input = [0n, 1n, 0xffffffffffffffffn]
  const value = new NeighborMassFootprint(input)
  const snapshot = value.words.map(String)
  const second = new NeighborMassFootprint(input.toReversed().concat(input))
  input.splice(0, input.length)
  Reflect.set(value.words, 0, ~0n)
  expect(value.words.map(String)).toStrictEqual(snapshot)
  expect(second.words.map(String)).toStrictEqual(snapshot)
  expect(value.overlap(second)).toBe(1)
  expect(value.unionCount(second)).toBe(value.popcount())
})

test("do not coerce, wrap or invoke accessors while reading uint64 inputs", () => {
  let reads = 0
  const deceptive = Object.defineProperty([0n], 0, {
    get() {
      reads++
      return 1n
    },
  })
  const sparse: bigint[] = []
  sparse.length = 1
  for (const invalid of [
    null,
    {},
    [1],
    [Number.MAX_SAFE_INTEGER + 1],
    ["1"],
    [null],
    [-1n],
    [1n << 64n],
    sparse,
    deceptive,
  ]) {
    expect(() => Reflect.construct(NeighborMassFootprint, [invalid])).toThrow()
    expect(() => Reflect.apply(neighborMassRoleSimilarity, null, [[], invalid])).toThrow()
  }
  expect(reads).toBe(0)
})

test("union and intersection populations agree with independent bit string counts", () => {
  for (let i = 0; i < 64; i++) {
    const bit = 1n << BigInt(i)
    const a = new NeighborMassFootprint([bit, 0n, 5n])
    const b = new NeighborMassFootprint([bit - 1n, bit, 7n, 0xffffffffffffffffn - bit])
    const setBits = (value: NeighborMassFootprint) =>
      value.words.map((w) => w.toString(2).padStart(64, "0")).join("")
    const left = setBits(a),
      right = setBits(b)
    let shared = 0,
      total = 0
    for (let j = 0; j < 512; j++) {
      if (left[j] === "1" && right[j] === "1") shared++
      if (left[j] === "1" || right[j] === "1") total++
    }
    expect(a.intersectionCount(b)).toBe(shared)
    expect(b.unionCount(a)).toBe(total)
    expect(a.overlap(b)).toBe(Math.fround(shared / total))
  }
})
