import { tanimoto } from "./sdr.ts"

// @aura-source src/belief.rs:L52-L67
// @aura-issue UP-099 (docs/references/upstream-issues.md#up-099)
const threshold = Math.fround(0.15)
const blockSize = 4096

type Row = { id: number; bits: Uint16Array }
type Join = (a: number, b: number) => void

// @aura-source src/belief.rs:L954-L1056
function inverted(block: readonly Row[]) {
  const offsets = new Uint32Array(65537)
  for (const { bits } of block)
    for (const bit of bits) offsets[bit + 1] = (offsets[bit + 1] ?? 0) + 1
  for (let i = 1; i < offsets.length; i++) offsets[i] = (offsets[i] ?? 0) + (offsets[i - 1] ?? 0)
  const filled = offsets.slice()
  const postings = new Uint16Array(offsets[65536] ?? 0)
  const counts = new Uint32Array(block.length)
  const touched: number[] = []
  function add(bits: Uint16Array, offset: number) {
    for (const bit of bits) {
      const next = filled[bit] ?? 0
      postings[next] = offset
      filled[bit] = next + 1
    }
  }
  function match({ id, bits }: Row, join: Join) {
    for (const bit of bits) {
      const until = filled[bit] ?? 0
      for (let cursor = offsets[bit] ?? 0; cursor < until; cursor++) {
        const offset = postings[cursor]
        if (offset === undefined) throw new Error("Missing claim posting")
        const seen = counts[offset] ?? 0
        if (!seen) touched.push(offset)
        counts[offset] = seen + 1
      }
    }
    for (const offset of touched) {
      const shared = counts[offset] ?? 0
      counts[offset] = 0
      const other = block[offset]
      if (!other) throw new Error("Missing claim posting source")
      const union = other.bits.length + bits.length - shared
      if (Math.fround(shared / union) >= threshold) join(other.id, id)
    }
    touched.length = 0
  }
  return { add, match }
}

// @aura-source src/belief.rs:L924-L952
function linkComponents(groups: readonly Row[][], join: Join) {
  const order = groups.flat()
  for (let start = 0; start < order.length; start += blockSize) {
    const block = order.slice(start, start + blockSize)
    const index = inverted(block)
    let cursor = 0
    for (const group of groups) {
      // Query before inserting the group. Its members are already connected.
      if (cursor > start) for (const row of group) index.match(row, join)
      for (const row of group) {
        if (cursor >= start && cursor < start + block.length) index.add(row.bits, cursor - start)
        cursor++
      }
    }
  }
}

// @aura-source src/belief.rs:L866-L953
// @aura-source src/belief.rs:L1060-L1102
export function clusterSdr(bits: readonly Uint16Array[]) {
  const rows = bits.map((bits, id) => ({ id, bits }))
  const parent = Uint32Array.from(rows.keys())
  const sizes = new Uint32Array(rows.length).fill(1)
  function root(i: number) {
    let next = parent[i] ?? i
    while (next !== i) {
      parent[i] = parent[next] ?? next
      i = next
      next = parent[i] ?? i
    }
    return i
  }
  function join(a: number, b: number) {
    let i = root(a),
      j = root(b)
    if (i === j) return
    if ((sizes[i] ?? 0) < (sizes[j] ?? 0)) [i, j] = [j, i]
    parent[j] = i
    sizes[i] = (sizes[i] ?? 0) + (sizes[j] ?? 0)
  }
  function groups() {
    const found = new Map<number, Row[]>()
    for (const row of rows) {
      const id = root(row.id)
      const members = found.get(id) ?? []
      members.push(row)
      found.set(id, members)
    }
    return [...found.values()]
  }
  const sample: Row[] = []
  for (const row of rows) {
    let matched = false
    for (const prior of sample) {
      if (tanimoto(prior.bits, row.bits) < threshold) continue
      matched = true
      join(row.id, prior.id)
      if (rows.length > 8) break
    }
    if (rows.length <= 8 || (!matched && sample.length < 8)) sample.push(row)
  }
  if (rows.length > 8) {
    const known = groups()
    if (known.length > 1) linkComponents(known, join)
  }
  return groups().map((group) => group.map((row) => row.id))
}
