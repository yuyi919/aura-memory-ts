// @aura-source src/index.rs:L18-L28
interface Document {
  readonly order: number
  readonly id: string
}
type Posting = Set<Document>

interface Candidate {
  readonly id: string
  readonly overlap: number
}

// @aura-source src/index.rs:L55-L147
export class InvertedIndex {
  readonly #documents = new Map<string, Document>()
  readonly #postings = new Map<number, Posting>()
  #next = 0

  clear(): void {
    this.#documents.clear()
    this.#postings.clear()
    this.#next = 0
  }

  contains(id: string): boolean {
    return this.#documents.has(id)
  }

  // Repeated add unions the bits without changing this document's tie order.
  add(id: string, bits: Uint16Array): void {
    let document = this.#documents.get(id)
    if (!document) {
      document = { id, order: this.#next++ }
      this.#documents.set(id, document)
    }
    for (const bit of bits) {
      let posting = this.#postings.get(bit)
      if (!posting) {
        posting = new Set()
        this.#postings.set(bit, posting)
      }
      posting.add(document)
    }
  }

  remove(id: string): boolean {
    return this.removeMany([id]) === 1
  }

  removeMany(ids: readonly string[]): number {
    const removed = new Set<Document>()
    for (const id of ids) {
      const document = this.#documents.get(id)
      if (document && this.#documents.delete(id)) removed.add(document)
    }
    if (removed.size === 0) return 0
    // Keep empty postings. They remain eligible for the rarity cutoff.
    for (const posting of this.#postings.values()) {
      if (posting.size < removed.size) {
        for (const doc of posting) if (removed.has(doc)) posting.delete(doc)
      } else {
        for (const doc of removed) posting.delete(doc)
      }
    }
    return removed.size
  }

  // @aura-source src/index.rs:L150-L252
  search(bits: Uint16Array, topK: number, minOverlap: number): Candidate[] {
    const postings: Posting[] = []
    for (const bit of bits) {
      const posting = this.#postings.get(bit)
      if (posting) postings.push(posting)
    }
    const maxBits = topK <= 10 ? 128 : topK <= 50 ? 256 : 512
    const counts = new Map<Document, number>()
    for (const posting of rarest(postings, maxBits)) {
      for (const doc of posting) counts.set(doc, (counts.get(doc) ?? 0) + 1)
    }
    return [...counts]
      .filter(([, count]) => count >= minOverlap)
      .sort(([a, x], [b, y]) => y - x || a.order - b.order)
      .slice(0, Math.min(10 * topK, 500))
      .map(([doc, overlap]) => ({ id: doc.id, overlap }))
  }
}

// @aura-source src/index.rs:L170-L184
// An unstable tie at the cutoff changes document counts. Match rustc 1.100.1
// on x86_64 for slices of bitmap references. Only partition the side containing
// the cutoff: the order within the chosen prefix does not affect counting.
// Adapted from rust-lang/rust@20ddd01716a87c0fcf06ae4752d85a4abc15bcdf,
// library/core/src/slice/sort (MIT, see ../THIRD-PARTY-NOTICES.md).
// unstable/mod.rs:114-138 and unstable/quicksort.rs:21-80
function rarest(rows: Posting[], limit: number): Posting[] {
  if (rows.length <= limit) return rows
  if (rows.every((row, i) => i === 0 || at(rows, i - 1).size <= row.size)) {
    return rows.slice(0, limit)
  }
  const depth = 2 * Math.floor(Math.log2(rows.length))
  return select(rows, limit, depth, undefined)
}

function select(
  rows: Posting[],
  count: number,
  depth: number,
  previous: number | undefined,
): Posting[] {
  if (rows.length <= 32) return smallSort(rows).slice(0, count)
  if (depth === 0) return heapSort(rows).slice(0, count)
  const pivot = choosePivot(rows, 0, rows.length)
  const size = at(rows, pivot).size
  const repeated = size === previous
  const split = partition(rows, pivot, repeated)
  if (count < split && !repeated) return select(rows.slice(0, split), count, depth - 1, previous)
  // A repeated pivot puts all equals first, and Rust leaves that side unsorted.
  if (count <= split + 1) return rows.slice(0, count)
  return rows
    .slice(0, split + 1)
    .concat(
      select(rows.slice(split + 1), count - split - 1, depth - 1, repeated ? undefined : size),
    )
}

function at(rows: Posting[], i: number): Posting {
  const row = rows[i]
  if (!row) throw new RangeError("Posting index out of bounds")
  return row
}

function swap(rows: Posting[], i: number, j: number): void {
  const first = at(rows, i)
  rows[i] = at(rows, j)
  rows[j] = first
}

// shared/pivot.rs:13-94. Median of three sampled eighths, including tie order.
function choosePivot(rows: Posting[], start: number, length: number): number {
  const step = Math.floor(length / 8)
  function sample(offset: number): number {
    const i = start + offset * step
    return length < 64 ? i : choosePivot(rows, i, step)
  }
  const a = sample(0)
  const b = sample(4)
  const c = sample(7)
  const ab = at(rows, a).size < at(rows, b).size
  const ac = at(rows, a).size < at(rows, c).size
  if (ab !== ac) return a
  const bc = at(rows, b).size < at(rows, c).size
  return bc !== ab ? c : b
}

// unstable/quicksort.rs:93-151,245-334. Rotate the first non-pivot row
// through the final slot of the cyclic Lomuto partition.
function partition(rows: Posting[], pivot: number, repeated: boolean): number {
  swap(rows, 0, pivot)
  const size = at(rows, 0).size
  const saved = at(rows, 1)
  let left = 0
  for (let i = 2; i <= rows.length; i++) {
    const row = i === rows.length ? saved : at(rows, i)
    rows[i - 1] = at(rows, left + 1)
    rows[left + 1] = row
    if (repeated ? row.size <= size : row.size < size) left++
  }
  swap(rows, 0, left)
  return left
}

// shared/smallsort.rs:311-530. Apply the same 9/13-input sorting networks.
// A stable sort then reproduces the insertion and merge steps on the remainder.
function smallSort(rows: Posting[]): Posting[] {
  function network(start: number, length: number): void {
    function stage(...pairs: [number, number][]): void {
      for (const [a, b] of pairs) {
        if (at(rows, start + a).size > at(rows, start + b).size) swap(rows, start + a, start + b)
      }
    }
    if (length >= 13) {
      stage([0, 12], [1, 10], [2, 9], [3, 7], [5, 11], [6, 8])
      stage([1, 6], [2, 3], [4, 11], [7, 9], [8, 10])
      stage([0, 4], [1, 2], [3, 6], [7, 8], [9, 10], [11, 12])
      stage([4, 6], [5, 9], [8, 11], [10, 12])
      stage([0, 5], [3, 8], [4, 7], [6, 11], [9, 10])
      stage([0, 1], [2, 5], [6, 9], [7, 8], [10, 11])
      stage([1, 3], [2, 4], [5, 6], [9, 10])
      stage([1, 2], [3, 4], [5, 7], [6, 8])
      stage([2, 3], [4, 5], [6, 7], [8, 9])
      stage([3, 4], [5, 6])
    } else if (length >= 9) {
      stage([0, 3], [1, 7], [2, 5], [4, 8])
      stage([0, 7], [2, 4], [3, 8], [5, 6])
      stage([0, 2], [1, 3], [4, 5], [7, 8])
      stage([1, 4], [3, 6], [5, 7])
      stage([0, 1], [2, 4], [3, 5], [6, 8])
      stage([2, 3], [4, 5], [6, 7])
      stage([1, 2], [3, 4], [5, 6])
    }
  }
  if (rows.length < 18) network(0, rows.length)
  else {
    const half = Math.floor(rows.length / 2)
    network(0, half)
    network(half, rows.length - half)
  }
  return rows.sort((a, b) => a.size - b.size)
}

// unstable/heapsort.rs:10-77. Depth guard for repeatedly skewed partitions.
function heapSort(rows: Posting[]): Posting[] {
  function sift(root: number, end: number): void {
    while (2 * root + 1 < end) {
      let child = 2 * root + 1
      if (child + 1 < end && at(rows, child).size < at(rows, child + 1).size) child++
      if (at(rows, root).size >= at(rows, child).size) break
      swap(rows, root, child)
      root = child
    }
  }
  for (let i = Math.floor(rows.length / 2) - 1; i >= 0; i--) sift(i, rows.length)
  for (let i = rows.length - 1; i > 0; i--) {
    swap(rows, 0, i)
    sift(0, i)
  }
  return rows
}
