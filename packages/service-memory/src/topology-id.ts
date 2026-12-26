// @aura-source src/topology.rs:L53-L76
// @aura-source src/neighbor_mass.rs:L51-L61
import { encodeUtf8 } from "@aura-memory/shared"

export type NodeId = bigint

export function checkedNodeId(value: unknown): NodeId {
  if (typeof value !== "bigint" || value < 0n || value > 0xffffffffffffffffn)
    throw new RangeError("Expected an unsigned 64-bit node ID")
  return value
}

export function fnv64(bytes: Uint8Array) {
  let hash = 0xcbf29ce484222325n
  for (const byte of bytes) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n)
  return hash
}

export function nodeIdFor(recordId: string): NodeId {
  if (typeof recordId !== "string" || /[\ud800-\udfff]/u.test(recordId))
    throw new TypeError("Expected a Unicode record ID")
  return fnv64(encodeUtf8(recordId))
}
