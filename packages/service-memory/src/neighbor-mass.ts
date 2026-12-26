// @aura-source src/neighbor_mass.rs:L47-L49
import { dataList } from "./list-input.ts"
import { checkedNodeId, fnv64, type NodeId } from "./topology-id.ts"

const wordCount = 8
const salts = 3

// @aura-source src/neighbor_mass.rs:L63-L105
export class NeighborMassFootprint {
  readonly #data = new DataView(new ArrayBuffer(wordCount * 8))
  readonly #population: number

  constructor(neighbors: readonly NodeId[]) {
    const bytes = new Uint8Array(9)
    const input = new DataView(bytes.buffer)
    let population = 0
    for (const raw of new Set(dataList(neighbors))) {
      input.setBigUint64(1, checkedNodeId(raw), true)
      for (let salt = 0; salt < salts; salt++) {
        bytes[0] = salt
        const bit = fnv64(bytes) % BigInt(wordCount * 64)
        const offset = Number(bit / 64n) * 8
        const word = this.#data.getBigUint64(offset, true)
        const updated = word | (1n << (bit % 64n))
        if (updated !== word) {
          this.#data.setBigUint64(offset, updated, true)
          population++
        }
      }
    }
    this.#population = population
  }

  get words(): readonly bigint[] {
    return Array.from({ length: wordCount }, (_, i) => this.#data.getBigUint64(i * 8, true))
  }

  // @aura-source src/neighbor_mass.rs:L107-L128
  popcount() {
    return this.#population
  }

  intersectionCount(other: NeighborMassFootprint) {
    let count = 0
    for (let offset = 0; offset < this.#data.byteLength; offset += 8) {
      let shared = this.#data.getBigUint64(offset, true) & other.#data.getBigUint64(offset, true)
      while (shared) {
        shared &= shared - 1n
        count++
      }
    }
    return count
  }

  unionCount(other: NeighborMassFootprint) {
    return this.#population + other.#population - this.intersectionCount(other)
  }

  // @aura-source src/neighbor_mass.rs:L130-L141
  // @aura-issue UP-037 (docs/references/upstream-issues.md#up-037)
  overlap(other: NeighborMassFootprint) {
    const intersection = this.intersectionCount(other)
    const union = this.#population + other.#population - intersection
    return union === 0 ? 0 : Math.fround(intersection / union)
  }
}

// @aura-source src/neighbor_mass.rs:L143-L160
export function neighborMassRoleSimilarity(left: readonly NodeId[], right: readonly NodeId[]) {
  return new NeighborMassFootprint(left).overlap(new NeighborMassFootprint(right))
}
