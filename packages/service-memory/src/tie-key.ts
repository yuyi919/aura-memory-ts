// @aura-source src/record.rs:L255-L260
// Seedless, one-shot XXH3-64 for non-cryptographic ordering. Adapted from
// xxhash-rust 0.8.15 (xxh3, xxh3_common, xxh32_common and xxh64_common).
// Boost Software License 1.0, see ../THIRD-PARTY-NOTICES.md.
import { encodeUtf8 } from "@aura-memory/shared"

const mask = 0xffffffffffffffffn
const prime32 = 0x9e3779b1n
const prime1 = 0x9e3779b185ebca87n
const prime2 = 0xc2b2ae3d27d4eb4fn
const prime3 = 0x165667b19e3779f9n

// xxh3_common::DEFAULT_SECRET, in byte order for unaligned little-endian reads.
const secret = new DataView(
  Uint8Array.from([
    0xb8, 0xfe, 0x6c, 0x39, 0x23, 0xa4, 0x4b, 0xbe, 0x7c, 0x01, 0x81, 0x2c, 0xf7, 0x21, 0xad, 0x1c,
    0xde, 0xd4, 0x6d, 0xe9, 0x83, 0x90, 0x97, 0xdb, 0x72, 0x40, 0xa4, 0xa4, 0xb7, 0xb3, 0x67, 0x1f,
    0xcb, 0x79, 0xe6, 0x4e, 0xcc, 0xc0, 0xe5, 0x78, 0x82, 0x5a, 0xd0, 0x7d, 0xcc, 0xff, 0x72, 0x21,
    0xb8, 0x08, 0x46, 0x74, 0xf7, 0x43, 0x24, 0x8e, 0xe0, 0x35, 0x90, 0xe6, 0x81, 0x3a, 0x26, 0x4c,
    0x3c, 0x28, 0x52, 0xbb, 0x91, 0xc3, 0x00, 0xcb, 0x88, 0xd0, 0x65, 0x8b, 0x1b, 0x53, 0x2e, 0xa3,
    0x71, 0x64, 0x48, 0x97, 0xa2, 0x0d, 0xf9, 0x4e, 0x38, 0x19, 0xef, 0x46, 0xa9, 0xde, 0xac, 0xd8,
    0xa8, 0xfa, 0x76, 0x3f, 0xe3, 0x9c, 0x34, 0x3f, 0xf9, 0xdc, 0xbb, 0xc7, 0xc7, 0x0b, 0x4f, 0x1d,
    0x8a, 0x51, 0xe0, 0x4b, 0xcd, 0xb4, 0x59, 0x31, 0xc8, 0x9f, 0x7e, 0xc9, 0xd9, 0x78, 0x73, 0x64,
    0xea, 0xc5, 0xac, 0x83, 0x34, 0xd3, 0xeb, 0xc3, 0xc5, 0x81, 0xa0, 0xff, 0xfa, 0x13, 0x63, 0xeb,
    0x17, 0x0d, 0xdd, 0x51, 0xb7, 0xf0, 0xda, 0x49, 0xd3, 0x16, 0x55, 0x26, 0x29, 0xd4, 0x68, 0x9e,
    0x2b, 0x16, 0xbe, 0x58, 0x7d, 0x47, 0xa1, 0xfc, 0x8f, 0xf8, 0xb8, 0xd1, 0x7a, 0xd0, 0x31, 0xce,
    0x45, 0xcb, 0x3a, 0x8f, 0x95, 0x16, 0x04, 0x28, 0xaf, 0xd7, 0xfb, 0xca, 0xbb, 0x4b, 0x40, 0x7e,
  ]).buffer,
)

function read64(data: DataView, offset: number): bigint {
  return data.getBigUint64(offset, true)
}

function fold(left: bigint, right: bigint): bigint {
  const product = left * right
  return (product & mask) ^ (product >> 64n)
}

function avalanche(value: bigint): bigint {
  const mixed = ((value ^ (value >> 37n)) * 0x165667919e3779f9n) & mask
  return mixed ^ (mixed >> 32n)
}

function avalanche64(value: bigint): bigint {
  const first = ((value ^ (value >> 33n)) * prime2) & mask
  const second = ((first ^ (first >> 29n)) * prime3) & mask
  return second ^ (second >> 32n)
}

function rotate(value: bigint, bits: bigint): bigint {
  return ((value << bits) | (value >> (64n - bits))) & mask
}

// xxh3::xxh3_64_0to16
function shortHash(data: DataView): bigint {
  const length = data.byteLength
  if (length === 0) return avalanche64(read64(secret, 56) ^ read64(secret, 64))
  if (length <= 3) {
    const packed =
      (data.getUint8(0) << 16) |
      (data.getUint8(length >> 1) << 24) |
      data.getUint8(length - 1) |
      (length << 8)
    const flip = secret.getUint32(0, true) ^ secret.getUint32(4, true)
    return avalanche64(BigInt((packed ^ flip) >>> 0))
  }
  if (length <= 8) {
    const high = BigInt(data.getUint32(0, true))
    const low = BigInt(data.getUint32(length - 4, true))
    const value = ((high << 32n) | low) ^ read64(secret, 8) ^ read64(secret, 16)
    const multiplier = 0x9fb21c651e98df25n
    let mixed = ((value ^ rotate(value, 49n) ^ rotate(value, 24n)) * multiplier) & mask
    mixed = ((mixed ^ ((mixed >> 35n) + BigInt(length))) * multiplier) & mask
    return mixed ^ (mixed >> 28n)
  }
  const low = read64(data, 0) ^ read64(secret, 24) ^ read64(secret, 32)
  const high = read64(data, length - 8) ^ read64(secret, 40) ^ read64(secret, 48)
  const swapped = new DataView(new ArrayBuffer(8))
  swapped.setBigUint64(0, low, false)
  return avalanche((BigInt(length) + read64(swapped, 0) + high + fold(low, high)) & mask)
}

function mix16(data: DataView, offset: number, secretOffset: number): bigint {
  return fold(
    read64(data, offset) ^ read64(secret, secretOffset),
    read64(data, offset + 8) ^ read64(secret, secretOffset + 8),
  )
}

// xxh3::xxh3_64_7to128 and xxh3_64_129to240
function mediumHash(data: DataView): bigint {
  const length = data.byteLength
  let sum = (BigInt(length) * prime1) & mask
  if (length <= 128) {
    // Each 32-byte round reads from both ends, overlapping for a partial round.
    for (let offset = 0; offset * 2 < length; offset += 16) {
      sum = (sum + mix16(data, offset, offset * 2)) & mask
      sum = (sum + mix16(data, length - 16 - offset, offset * 2 + 16)) & mask
    }
    return avalanche(sum)
  }
  for (let offset = 0; offset < 128; offset += 16) {
    sum = (sum + mix16(data, offset, offset)) & mask
  }
  sum = avalanche(sum)
  for (let offset = 128; offset + 16 <= length; offset += 16) {
    sum = (sum + mix16(data, offset, offset - 128 + 3)) & mask
  }
  return avalanche((sum + mix16(data, length - 16, 136 - 17)) & mask)
}

// xxh3::accumulate_512_scalar and scramble_acc_scalar
const stripeLength = 64
const blockLength = 16 * stripeLength
const initial = [
  0xc2b2ae3dn,
  prime1,
  prime2,
  prime3,
  0x85ebca77c2b2ae63n,
  0x85ebca77n,
  0x27d4eb2f165667c5n,
  prime32,
]

function accumulate(acc: DataView, data: DataView, offset: number, secretOffset: number): void {
  for (let lane = 0; lane < stripeLength; lane += 8) {
    const value = read64(data, offset + lane)
    const keyed = value ^ read64(secret, secretOffset + lane)
    const product = (keyed & 0xffffffffn) * (keyed >> 32n)
    const adjacent = lane ^ 8
    acc.setBigUint64(adjacent, (read64(acc, adjacent) + value) & mask, true)
    acc.setBigUint64(lane, (read64(acc, lane) + product) & mask, true)
  }
}

function scramble(acc: DataView): void {
  for (let lane = 0; lane < stripeLength; lane += 8) {
    const value = read64(acc, lane)
    const keyed = value ^ (value >> 47n) ^ read64(secret, secret.byteLength - stripeLength + lane)
    acc.setBigUint64(lane, (keyed * prime32) & mask, true)
  }
}

// xxh3::hash_long_internal_loop and merge_accs
function longHash(data: DataView): bigint {
  const acc = new DataView(new ArrayBuffer(stripeLength))
  initial.forEach((value, index) => acc.setBigUint64(index * 8, value, true))

  // Reserve the final stripe for its own secret offset even at a block boundary.
  const last = data.byteLength - stripeLength
  for (let offset = 0; offset < last; offset += stripeLength) {
    const withinBlock = offset % blockLength
    accumulate(acc, data, offset, (withinBlock / stripeLength) * 8)
    if (withinBlock + stripeLength === blockLength) scramble(acc)
  }
  accumulate(acc, data, last, secret.byteLength - stripeLength - 7)

  let sum = (BigInt(data.byteLength) * prime1) & mask
  for (let offset = 0; offset < stripeLength; offset += 16) {
    sum = (sum + mix16(acc, offset, 11 + offset)) & mask
  }
  return avalanche(sum)
}

// @aura-source src/record.rs:L255-L260
export function tieKey(content: string): bigint {
  return xxh3(encodeUtf8(content))
}

// @aura-source src/ngram.rs:L69-L86
// Byte windows can start in the middle of a UTF-8 scalar.
export function xxh3(bytes: Uint8Array): bigint {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (data.byteLength <= 16) return shortHash(data)
  if (data.byteLength <= 240) return mediumHash(data)
  return longHash(data)
}
