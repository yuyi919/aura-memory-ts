import { dataList } from "./list-input.ts"

// @aura-source src/cortex.rs:L98-L104
const u64 = (n: bigint) => BigInt.asUintN(64, n)
const rotate = (n: bigint, k: bigint) => u64(n << k) | (n >> (64n - k))

// @aura-issue UP-117 (docs/references/upstream-issues.md#up-117)
export function hashIndices(indices: readonly number[] | Uint16Array): bigint {
  let a = 0x736f6d6570736575n,
    b = 0x646f72616e646f6dn
  let c = 0x6c7967656e657261n,
    d = 0x7465646279746573n
  function round() {
    a = u64(a + b)
    b = rotate(b, 13n) ^ a
    a = rotate(a, 32n)
    c = u64(c + d)
    d = rotate(d, 16n) ^ c
    a = u64(a + d)
    d = rotate(d, 21n) ^ a
    c = u64(c + b)
    b = rotate(b, 17n) ^ c
    c = rotate(c, 32n)
  }
  function write(word: bigint) {
    d ^= word
    round()
    a ^= word
  }
  const n = indices.length
  write(BigInt(n))
  for (let i = 0; i + 1 < n; i += 2)
    write(BigInt(indices[i] ?? 0) | (BigInt(indices[i + 1] ?? 0) << 32n))
  const tail = n % 2 === 0 ? 0n : BigInt(indices[n - 1] ?? 0)
  write((BigInt((8 + n * 4) % 256) << 56n) | tail)
  c ^= 255n
  round()
  round()
  round()
  return a ^ b ^ c ^ d
}

// @aura-source src/cortex.rs:L100-L104
export function cortexSignature(indices: readonly number[]) {
  return hashIndices(
    dataList(indices).map((item) => {
      if (typeof item !== "number" || !Number.isInteger(item) || item < 0 || item > 0xffffffff)
        throw new RangeError("Expected u32 indices")
      return item
    }),
  )
}
