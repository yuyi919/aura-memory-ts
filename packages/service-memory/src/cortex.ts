import { Schema } from "effect"
import { validId } from "./belief-input.ts"
import { hashIndices } from "./cortex-signature.ts"
import { ReflexQuery, type ReflexPayload } from "./generated/memory.ts"
import { dataFields, dataList, ownField } from "./list-input.ts"
import { decodeReflexPayload, hasText } from "./model.ts"
import { SdrEncoder } from "./sdr.ts"
import { textOf } from "./semantic-words.ts"

// @aura-source src/cortex.rs:L40-L42
const capacity = 10000
const parse = Schema.decodeUnknownSync(ReflexQuery, { onExcessProperty: "error" })
const encoder = new SdrEncoder()
type Entry = { payload: ReflexPayload; key: string; signature: bigint }

// @aura-source src/cortex.rs:L47-L70
function scalar(input: number) {
  const rounded = Math.fround(input)
  if (!Number.isFinite(rounded)) throw new RangeError("Reflex value exceeds f32")
  return rounded
}

function capture(input: unknown) {
  const data = dataFields(input)
  const fields = dataFields(data.record)
  if (Object.hasOwn(fields, "tags")) fields.tags = dataList(fields.tags)
  data.record = fields
  if (data.coords !== null) data.coords = dataFields(data.coords)
  const { record, coords, docId, intensity, identity } = decodeReflexPayload(data)
  if (
    !validId(record.id) ||
    !/^(?:0|[1-9][0-9]{0,19})$/u.test(docId) ||
    BigInt(docId) > 0xffff_ffff_ffff_ffffn
  )
    throw new TypeError("Invalid reflex identifier")
  const tags = ownField(record, "tags")
  if (tags) Object.freeze(tags)
  Object.setPrototypeOf(record, null)
  return Object.freeze({
    record: Object.freeze(record),
    identity,
    docId,
    intensity: scalar(intensity),
    coords:
      coords === null
        ? null
        : Object.freeze({ x: scalar(coords.x), y: scalar(coords.y), z: scalar(coords.z) }),
  })
}

// @aura-source src/cortex.rs:L100-L117
// @aura-issue UP-116 (docs/references/upstream-issues.md#up-116)
function keyOf(text: string, identity: boolean) {
  if (!hasText(text)) throw new TypeError("Expected reflex text")
  const signature = hashIndices(encoder.encode(text, identity))
  return { signature, key: signature.toString(16) + (identity ? ":i" : ":g") + text }
}

// @aura-source src/cortex.rs:L76-L96
export class ActiveCortex {
  readonly #namespace: string
  readonly #buckets = new Map<string, Set<string>>()
  readonly #cold = new Map<string, Entry>()
  readonly #hot = new Map<string, Entry>()
  #evicted: Uint32Array | undefined
  #hits = 0n
  #misses = 0n

  constructor(namespace: string) {
    if (!validId(textOf(namespace))) throw new TypeError("Invalid reflex namespace")
    this.#namespace = namespace
  }

  #scope(namespace: string) {
    if (namespace !== this.#namespace) throw new TypeError("Mismatched reflex namespace")
  }

  #drop(id: string) {
    const old = this.#cold.get(id) ?? this.#hot.get(id)
    if (!old) return null
    this.#cold.delete(id)
    this.#hot.delete(id)
    const ids = this.#buckets.get(old.key)
    ids?.delete(id)
    if (!ids?.size) this.#buckets.delete(old.key)
    return old.payload
  }

  // A lost source can make a formerly ambiguous lookup look unique.
  // A bounded Bloom filter can only cause extra misses until clear().
  #incomplete(signature: bigint, mark = false) {
    if (mark) this.#evicted ??= new Uint32Array(1 << 15)
    const bits = this.#evicted
    if (!bits) return false
    for (const shift of [0n, 20n, 40n]) {
      const index = Number((signature >> shift) & 0xfffffn)
      const word = index >>> 5,
        mask = 1 << (index & 31)
      const before = bits[word] ?? 0
      if (mark) bits[word] = before | mask
      else if (!(before & mask)) return false
    }
    return true
  }

  // @aura-source src/cortex.rs:L152-L171
  // @aura-issue UP-115 (docs/references/upstream-issues.md#up-115)
  #evict() {
    let left = capacity / 10
    for (const queue of [this.#cold, this.#hot])
      for (const [id, entry] of queue) {
        this.#incomplete(entry.signature, true)
        this.#drop(id)
        if (--left === 0) return
      }
  }

  // @aura-source src/aura.rs:L1979-L1989
  // @aura-source src/cortex.rs:L106-L118
  // @aura-issue UP-114 (docs/references/upstream-issues.md#up-114)
  insert(input: ReflexPayload) {
    const payload = capture(input)
    const { record, identity } = payload
    const { id, namespace, content } = record
    this.#scope(namespace)
    const pinned = ownField(record, "pinned")
    if (!identity && pinned !== true) {
      if (pinned === undefined) throw new TypeError("Missing explicit anchor decision")
      this.#drop(id)
      return false
    }
    const { key, signature } = keyOf(content, identity)
    this.#drop(id)
    if (this.len() >= capacity) this.#evict()
    const bucket = this.#buckets.get(key) ?? new Set<string>()
    bucket.add(id)
    this.#buckets.set(key, bucket)
    this.#cold.set(id, { key, payload, signature })
    return true
  }

  // @aura-source src/record.rs:L286-L303
  #find(input: ReflexQuery) {
    const { namespace, text, at, identity } = parse(dataFields(input))
    this.#scope(namespace)
    const { key, signature } = keyOf(text, identity)
    const ids = this.#buckets.get(key)
    if (!ids || this.#incomplete(signature)) return null
    let found: Entry | null = null
    for (const id of ids) {
      const entry = this.#cold.get(id) ?? this.#hot.get(id)
      if (!entry) throw new Error("Missing reflex payload")
      const { record } = entry.payload
      const start = ownField(record, "validFrom"),
        end = ownField(record, "validUntil")
      if ((start !== undefined && at < start) || (end !== undefined && at >= end)) continue
      if (found) return null
      found = entry
    }
    return found
  }

  // @aura-source src/cortex.rs:L120-L143
  getReflex(input: ReflexQuery): ReflexPayload | null {
    const entry = this.#find(input)
    if (!entry) {
      this.#misses = BigInt.asUintN(64, this.#misses + 1n)
      return null
    }
    const id = entry.payload.record.id
    this.#cold.delete(id)
    this.#hot.delete(id)
    this.#hot.set(id, entry)
    this.#hits = BigInt.asUintN(64, this.#hits + 1n)
    return entry.payload
  }
  contains(input: ReflexQuery) {
    return this.#find(input) !== null
  }

  // @aura-source src/cortex.rs:L145-L150
  remove(namespace: string, id: string) {
    this.#scope(namespace)
    if (!validId(textOf(id))) throw new TypeError("Invalid anchor ID")
    return this.#drop(id)
  }

  // @aura-source src/cortex.rs:L173-L216
  len() {
    return this.#cold.size + this.#hot.size
  }
  isEmpty() {
    return this.len() === 0
  }
  hitRate() {
    const hits = Number(this.#hits),
      total = hits + Number(this.#misses)
    return total ? hits / total : 0
  }
  stats() {
    const percent = this.hitRate() * 100
    // Only quarter and three-quarter ties are exact binary tenths midpoints.
    const rate = percent % 1 === 0.25 ? Math.floor(percent) + ".2" : percent.toFixed(1)
    return (
      "ActiveCortex | Entries: " +
      this.len() +
      " | Hits: " +
      this.#hits.toString() +
      " | Misses: " +
      this.#misses.toString() +
      " | HitRate: " +
      rate +
      "%"
    )
  }
  clear() {
    this.#evicted = undefined
    this.#buckets.clear()
    this.#cold.clear()
    this.#hot.clear()
    this.#hits = 0n
    this.#misses = 0n
  }
}
