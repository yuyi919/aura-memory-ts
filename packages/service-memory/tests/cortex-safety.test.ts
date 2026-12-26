import { expect, test } from "vite-plus/test"
import rawCortex from "../../../fixtures/golden/phase-4/cortex-issues.json" with { type: "json" }
import { ActiveCortex, cortexSignature, type ReflexPayload } from "../src/index.ts"
import { SdrEncoder } from "../src/sdr.ts"

function anchor(id: string, content = id): ReflexPayload {
  return {
    record: { id, namespace: "ops", content, pinned: true, tags: ["anchor"] },
    identity: false,
    coords: null,
    intensity: 0.75,
    docId: "1",
  }
}
function reflex(text: string, at = 10, identity = false) {
  return { namespace: "ops", at, text, identity }
}
function label(i: number) {
  return String(i).padStart(4, "0")
}

for (const { input, expected, name, issue } of rawCortex.cases) {
  if (issue === "UP-114") {
    test("UP-114 evict only on an actual addition " + name, () => {
      const c = new ActiveCortex("ops")
      for (let i = 0; i < 10000; i++) {
        const text = label(i)
        c.insert({ ...anchor(text), docId: String(i) })
        if (c.getReflex(reflex(text))?.docId !== String(i)) throw new Error("Missing hot record")
      }
      const target = input.target
      if (target === undefined) throw new Error("Missing target")
      const text = label(target)
      expect(c.len()).toBe(10000)
      expect(c.contains(reflex(label(0)))).toBe(true)
      expect(() => c.insert({ ...anchor("outside"), docId: "18446744073709551616" })).toThrow()
      c.insert({ ...anchor(text), docId: "4294967295" })
      const len = c.len(),
        stats = c.stats(),
        first = name === "new" ? 1000 : 0
      for (let i = 0; i <= target; i++)
        if (c.contains(reflex(label(i))) !== i >= first)
          throw new Error("Unexpected survivor at " + i)
      const docId = c.getReflex(reflex(text))?.docId
      if (name === "new") expect({ first, last: target, len, stats, docId }).toStrictEqual(expected)
      else {
        expect(expected.len).toBe(9000)
        expect(expected.first).toBe(1000)
        expect(len).toBe(10000)
        expect(docId).toBe(expected.docId)
      }
    })
  } else if (issue === "UP-115") {
    test("UP-115 never hit entries leave before the very first hit", () => {
      if (typeof expected.first !== "string") throw new Error("Missing Rust access counter")
      expect(expected.first.includes("access_count: 0,")).toBe(true)
      expect(expected.never?.includes("access_count: 0,")).toBe(true)
      expect(expected.second?.includes("access_count: 1,")).toBe(true)
      const c = new ActiveCortex("ops")
      for (let i = 0; i < 10000; i++) c.insert(anchor(label(i)))
      expect(c.getReflex(reflex(label(0)))?.docId).toBe("1")
      expect(c.contains(reflex(label(1)))).toBe(true)
      c.insert(anchor(label(10000)))
      expect(c.len()).toBe(9001)
      for (let i = 0; i <= 10000; i++)
        if (c.contains(reflex(label(i))) !== (i === 0 || i > 1000))
          throw new Error("Unexpected cold eviction at " + i)
    })
  } else {
    test("UP-116 equal SDRs do not authorize a different text " + name, () => {
      const { left, right } = input
      if (!left || !right) throw new Error("Missing equal projection pair")
      const sdr = new SdrEncoder()
      const a = sdr.encode(left),
        b = sdr.encode(right)
      expect([...a]).toStrictEqual([...b])
      expect(a.length).toBe(expected.bits)
      expect(
        "0x" +
          cortexSignature([...a])
            .toString(16)
            .padStart(16, "0"),
      ).toBe(expected.signature)
      expect(expected.before).toBe(left)
      expect(expected.after).toBe(right)
      expect(expected.len).toBe(1)
      const c = new ActiveCortex("ops")
      c.insert(anchor("left", left))
      expect(c.getReflex(reflex(right))).toBe(null)
      c.insert(anchor("right", right))
      expect(c.len()).toBe(2)
      expect(c.getReflex(reflex(left))?.record.id).toBe("left")
      expect(c.getReflex(reflex(right))?.record.id).toBe("right")
    })
  }
}

test("identical text in separate validity intervals returns only the unique current record", () => {
  const c = new ActiveCortex("ops")
  const text = "Emergency stop"
  const a = anchor("old", text),
    b = anchor("fresh", text)
  c.insert({ ...a, record: { ...a.record, validFrom: 1, validUntil: 10 } })
  c.insert({ ...b, record: { ...b.record, validFrom: 10, validUntil: 20 } })
  expect(c.getReflex(reflex(text, 0.99))).toBe(null)
  expect(c.getReflex(reflex(text, 1))?.record.id).toBe("old")
  expect(c.getReflex(reflex(text, 10))?.record.id).toBe("fresh")
  expect(c.getReflex(reflex(text, 20))).toBe(null)
  c.insert(anchor("ambiguous", text))
  expect(c.contains(reflex(text, 9))).toBe(false)
  expect(c.getReflex(reflex(text, 10))).toBe(null)
  expect(c.remove("ops", "ambiguous")?.record.id).toBe("ambiguous")
  expect(c.getReflex(reflex(text, 10))?.record.id).toBe("fresh")
})

test("scope, record replacement, identity and explicit pin removal are independent", () => {
  const c = new ActiveCortex("ops")
  const a = anchor("a", "halt")
  c.insert(a)
  expect(c.getReflex(reflex("halt", 10, true))).toBe(null)
  const stats = c.stats()
  expect(() => c.contains({ ...reflex("halt"), namespace: "elsewhere" })).toThrow()
  expect(() => c.getReflex({ ...reflex("halt"), namespace: "elsewhere" })).toThrow()
  expect(() => c.remove("elsewhere", "a")).toThrow()
  expect(() => c.insert({ ...a, record: { ...a.record, namespace: "elsewhere" } })).toThrow()
  expect(() => c.insert({ ...a, record: { namespace: "ops", id: "a", content: "halt" } })).toThrow()
  expect(c.stats()).toBe(stats)
  expect(c.contains(reflex("halt"))).toBe(true)
  c.insert({ ...a, identity: true, record: { ...a.record, content: "pause", pinned: false } })
  expect(c.len()).toBe(1)
  expect(c.getReflex(reflex("halt"))).toBe(null)
  expect(c.getReflex(reflex("pause", 10, true))?.record.id).toBe("a")
  expect(c.getReflex(reflex("pause"))).toBe(null)
  expect(c.insert({ ...a, record: { ...a.record, content: "pause", pinned: false } })).toBe(false)
  expect(c.getReflex(reflex("pause", 10, true))).toBe(null)
  expect(c.isEmpty()).toBe(true)
})

test("a malformed update cannot clear an existing anchor or update usage counters", () => {
  const c = new ActiveCortex("ops")
  const a = anchor("a", "hold")
  c.insert(a)
  let calls = 0
  const trapped = Object.defineProperty({ ...a }, "coords", {
    get() {
      calls++
      return null
    },
  })
  const bad: unknown[] = [
    trapped,
    { ...a, extra: "ignore" },
    { ...a, record: { ...a.record, tags: Array<string>(1) } },
    { ...a, record: { ...a.record, content: "\ud800" } },
    { ...a, record: { ...a.record, content: " " } },
    { ...a, record: { ...a.record, validFrom: 1, validUntil: 1 } },
    { ...a, record: { ...a.record, id: "\0" } },
    { ...a, coords: { x: 1, y: 2, z: 1e39 } },
    { ...a, intensity: NaN },
    { ...a, intensity: 1e40 },
    { ...a, coords: { x: 0, y: 0 } },
    Object.assign(Object.create({ text: "inherited" }), a),
    ...["-1", "01", " 12", "1.5", "0x10", "18446744073709551616"].map((docId) => ({ ...a, docId })),
  ]
  for (const input of bad) expect(() => c.insert(input as ReflexPayload)).toThrow()
  expect(() => c.getReflex(reflex("hold", NaN))).toThrow()
  expect(() => c.getReflex(reflex("\udfff"))).toThrow()
  expect(() => new ActiveCortex(" ")).toThrow()
  expect(c.stats()).toBe("ActiveCortex | Entries: 1 | Hits: 0 | Misses: 0 | HitRate: 0.0%")
  const stored = c.getReflex(reflex("hold"))
  if (!stored) throw new Error("Lost original reflex")
  expect(Object.getPrototypeOf(stored.record)).toBe(null)
  expect({ ...stored, record: { ...stored.record } }).toStrictEqual(a)
  expect(calls).toBe(0)
})
test("all payload fields are isolated from callers and results", () => {
  const c = new ActiveCortex("ops")
  const a = { ...anchor("a", "left"), coords: { x: -0, y: 3, z: 5 } }
  c.insert(a)
  expect(Reflect.set(a.record, "content", "host mutation")).toBe(true)
  expect(Reflect.set(a.record.tags ?? [], 0, "new")).toBe(true)
  a.coords.y = 123
  const result = c.getReflex(reflex("left"))
  if (!result || !result.coords || !result.record.tags) throw new Error("Missing result")
  expect(Reflect.set(result.coords, "z", 0)).toBe(false)
  expect(Reflect.set(result.record, "content", "rewritten")).toBe(false)
  expect(Reflect.set(result.record.tags, 0, "other")).toBe(false)
  expect(Reflect.set(result, "docId", "55")).toBe(false)
  const stored = c.getReflex(reflex("left"))
  if (!stored) throw new Error("Lost isolated reflex")
  expect(Object.getPrototypeOf(stored.record)).toBe(null)
  expect({ ...stored, record: { ...stored.record } }).toStrictEqual({
    ...anchor("a", "left"),
    coords: { x: -0, y: 3, z: 5 },
  })
  expect(c.contains(reflex("host mutation"))).toBe(false)
})

test("an inherited pin or validity boundary is never a cache instruction", () => {
  const c = new ActiveCortex("ops")
  const a = anchor("a", "halt")
  c.insert(a)
  const absent = { ...a, record: { id: "b", content: "other", namespace: "ops" } }
  for (const [key, value] of [
    ["pinned", true],
    ["validUntil", 1],
    ["validFrom", 20],
  ] as const) {
    expect(Object.hasOwn(Object.prototype, key)).toBe(false)
    let visible = false,
      accepted = false
    try {
      Object.defineProperty(Object.prototype, key, { value, configurable: true, writable: true })
      visible = c.contains(reflex("halt"))
      try {
        accepted = c.insert(absent)
      } catch {
        accepted = false
      }
    } finally {
      Reflect.deleteProperty(Object.prototype, key)
    }
    expect(visible).toBe(true)
    expect(accepted).toBe(false)
    expect(c.len()).toBe(1)
  }
})

test("invalid u32 inputs are not coerced, sorted or silently truncated", () => {
  const bad = [-1, 0.1, NaN, Infinity, 4294967296]
  for (const n of bad) expect(() => cortexSignature([n])).toThrow()
  expect(() => cortexSignature(Array<number>(1))).toThrow()
  let reads = 0
  const tampered = Object.defineProperty([1], "0", {
    get() {
      reads++
      return 1
    },
  })
  expect(() => cortexSignature(tampered)).toThrow()
  expect(reads).toBe(0)
  expect(cortexSignature([1, 2]) === cortexSignature([2, 1])).toBe(false)
  expect(cortexSignature([1]) === cortexSignature([1, 1])).toBe(false)
})

test("capacity eviction cannot resolve ambiguous live anchors even on partial reload", () => {
  const c = new ActiveCortex("ops")
  const q = reflex("hold")
  c.insert(anchor("first", "hold"))
  c.insert(anchor("another", "released"))
  for (let i = 0; i < 9997; i++) c.insert(anchor(label(i)))
  c.insert(anchor("second", "hold"))
  expect(c.len()).toBe(10000)
  expect(c.getReflex(q)).toBe(null)
  c.insert(anchor("tail"))
  expect(c.len()).toBe(9001)
  expect(c.getReflex(q)).toBe(null)
  expect(c.contains(q)).toBe(false)
  c.insert(anchor("third", "released"))
  expect(c.getReflex(reflex("released"))).toBe(null)
  c.remove("ops", "second")
  c.insert(anchor("second", "hold"))
  expect(c.getReflex(q)).toBe(null)
  expect(c.contains(reflex("tail"))).toBe(true)
  c.clear()
  c.insert(anchor("second", "hold"))
  expect(c.getReflex(q)?.record.id).toBe("second")
})

test("absent fields of cached and returned records remain absent if host prototypes change", () => {
  const c = new ActiveCortex("ops")
  const content = "Identity trigger"
  c.insert({ ...anchor("i"), record: { id: "i", namespace: "ops", content }, identity: true })
  const q = reflex(content, 10, true)
  const hit = c.getReflex(q)
  if (!hit) throw new Error("Expected reflex")
  for (const [key, value] of [
    ["pinned", true],
    ["tags", ["host"]],
    ["validFrom", 20],
    ["validUntil", 1],
  ] as const) {
    expect(Object.hasOwn(Object.prototype, key)).toBe(false)
    let old: unknown, current: unknown
    try {
      Object.defineProperty(Object.prototype, key, { value, writable: true, configurable: true })
      old = hit.record[key]
      current = c.getReflex(q)?.record[key]
    } finally {
      Reflect.deleteProperty(Object.prototype, key)
    }
    expect(old).toBe(undefined)
    expect(current).toBe(undefined)
  }
  expect(Object.getPrototypeOf(c.remove("ops", "i")?.record ?? {})).toBe(null)
})
