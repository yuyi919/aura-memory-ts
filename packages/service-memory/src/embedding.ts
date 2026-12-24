// @aura-source src/embedding.rs:L282-L293
// @aura-source src/embedding.rs:L328-L350
import type { Hit, MemoryRecord } from "./generated/memory.ts"
import { compareUtf8 } from "./lexical.ts"

const f32 = Math.fround
type Vector = { values: Float32Array; norm: number }
type Partition = {
  dimensions?: number
  documents: Map<string, { content: string; vector?: Vector }>
}

// @aura-source src/embedding.rs:L361-L371
// @aura-source src/embedding.rs:L379-L389
// Copy provider data and compute each norm once, in Rust's accumulation order.
function snapshot(vector: readonly number[], dimensions?: number): Vector | undefined {
  if (!Array.isArray(vector) || !vector.length) return
  if (dimensions !== undefined && vector.length !== dimensions) return
  const values = new Float32Array(vector.length)
  let squared = 0
  for (let i = 0; i < values.length; i++) {
    if (!Object.hasOwn(vector, i)) return
    const value: unknown = vector[i]
    if (typeof value !== "number") return
    const x = f32(value)
    if (!Number.isFinite(x)) return
    values[i] = x
    squared = f32(squared + f32(x * x))
  }
  return { values, norm: f32(Math.sqrt(squared)) }
}

// @aura-source src/embedding.rs:L373-L395
function cosine(query: Vector, document: Vector): number {
  if (query.values.length !== document.values.length) return 0
  const denominator = f32(query.norm * document.norm)
  if (denominator === 0) return 0
  let dot = 0
  for (let i = 0; i < query.values.length; i++) {
    const x = query.values[i]
    const y = document.values[i]
    if (x === undefined || y === undefined) return 0
    dot = f32(dot + f32(x * y))
  }
  const score = f32(dot / denominator)
  // Rust's f32::max(0.0) also discards NaN from overflow, but allows scores above one.
  return score > 0 ? score : 0
}

// One in-memory store per namespace. The caller supplies the time-filtered rows.
export class EmbeddingIndex {
  readonly #partitions = new Map<string, Partition>()

  // The latest completed save owns this slot, regardless of provider completion order.
  // A failed/interrupted callback clears its own placeholder, never a later writer's.
  reserve(record: MemoryRecord) {
    const { namespace, id, content } = record
    const partition: Partition = this.#partitions.get(namespace) ?? { documents: new Map() }
    this.#partitions.set(namespace, partition)
    const pending = { content }
    partition.documents.set(id, pending)
    return (vector: readonly number[] | undefined) => {
      if (partition.documents.get(id) !== pending) return
      if (vector && this.add(record, vector)) return
      partition.documents.delete(id)
      if (!partition.documents.size) this.#partitions.delete(namespace)
    }
  }

  add({ namespace, id, content }: MemoryRecord, vector: readonly number[]): boolean {
    let partition = this.#partitions.get(namespace)
    const copy = snapshot(vector, partition?.dimensions)
    if (!copy) return false
    if (!partition) {
      partition = { documents: new Map() }
      this.#partitions.set(namespace, partition)
    }
    partition.dimensions ??= copy.values.length
    partition.documents.set(id, { content, vector: copy })
    return true
  }

  #lookup({ namespace, id, content }: MemoryRecord): Vector | undefined {
    const entry = this.#partitions.get(namespace)?.documents.get(id)
    return entry?.content === content ? entry.vector : undefined
  }

  // @aura-source src/embedding.rs:L313-L316
  hasVisible(visible: readonly MemoryRecord[]): boolean {
    return visible.some((record) => this.#lookup(record) !== undefined)
  }

  // @aura-source src/embedding.rs:L328-L350
  search(
    visible: readonly MemoryRecord[],
    vector: readonly number[],
    limit: number,
  ): readonly Hit[] {
    const first = visible[0]
    if (!first || limit <= 0) return []
    const partition = this.#partitions.get(first.namespace)
    if (!partition) return []
    const query = snapshot(vector, partition.dimensions)
    if (!query) return []
    const hits: Hit[] = []
    for (const record of visible) {
      if (record.namespace !== first.namespace) continue
      const document = this.#lookup(record)
      if (!document) continue
      const score = cosine(query, document)
      if (score > 0) hits.push({ record, score })
    }
    // Embedding ties go straight to ID, unlike the content-based tie key in RRF.
    return hits
      .sort((a, b) => b.score - a.score || compareUtf8(a.record.id, b.record.id))
      .slice(0, limit)
  }
}
