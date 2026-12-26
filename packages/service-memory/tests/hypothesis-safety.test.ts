import { expect, test } from "vite-plus/test"
import { scoreHypothesis, type HypothesisEvidence, type HypothesisInput } from "../src/index.ts"

const at = 28 * 86_400
const sample: HypothesisEvidence = {
  id: "a",
  namespace: "lab",
  createdAt: 0,
  confidence: 0.9,
  supportMass: 0,
  conflictMass: 0,
}
const group: HypothesisInput = { beliefId: "orchard", namespace: "lab", at, evidence: [sample] }
const preview = (...evidence: readonly HypothesisEvidence[]) =>
  scoreHypothesis({ ...group, evidence })

test("touching old evidence cannot rejuvenate it, including validFrom = 0", () => {
  const stale = preview(sample)
  expect(stale.recency < 1).toBe(true)
  expect(preview({ ...sample, lastActivated: at })).toStrictEqual(stale)
  expect(preview({ ...sample, createdAt: at, validFrom: 0 })).toStrictEqual(stale)
  expect(preview({ ...sample, createdAt: at, validFrom: -1 })).toStrictEqual(stale)
  expect(preview({ ...sample, validFrom: at }).recency).toBe(1)
})

test("reject a whole snapshot with any future, expired or foreign evidence", () => {
  const other = { ...sample, id: "b" }
  for (const row of [
    { ...other, createdAt: at + 1 },
    { ...other, validFrom: at + 1 },
    { ...other, validUntil: at },
    { ...other, validUntil: 1 },
    { ...other, validFrom: at, validUntil: at },
    { ...other, namespace: "lab " },
  ])
    expect(() => preview(sample, row)).toThrow()
  expect(preview(sample, { ...other, validFrom: at, validUntil: at + 1 }).recency).toBe(1)
})

test("require actual records, unique identities and unambiguous group delimiters", () => {
  expect(() => preview()).toThrow()
  expect(() => preview(sample, { ...sample, confidence: 0.1 })).toThrow()
  for (const id of ["", "\u0085", "\udc00", "a\0b"]) {
    expect(() => preview({ ...sample, id })).toThrow()
    expect(() => scoreHypothesis({ ...group, beliefId: id })).toThrow()
  }
  expect(() =>
    scoreHypothesis({ ...group, namespace: " ", evidence: [{ ...sample, namespace: " " }] }),
  ).toThrow()
  expect(preview({ ...sample, id: "__proto__" }).prototypeRecordIds).toStrictEqual(["__proto__"])
})

test("require finite fields and u32 masses before f32 narrowing", () => {
  for (const bad of [NaN, Infinity, -Infinity, -0.1]) {
    expect(() => scoreHypothesis({ ...group, at: bad })).toThrow()
    expect(() => preview({ ...sample, createdAt: bad })).toThrow()
    expect(() => preview({ ...sample, lastActivated: bad })).toThrow()
  }
  for (const bad of [NaN, Infinity, -Infinity]) {
    expect(() => preview({ ...sample, validFrom: bad })).toThrow()
    expect(() => preview({ ...sample, validUntil: bad })).toThrow()
  }
  for (const confidence of [NaN, -Number.MIN_VALUE, 1 + Number.EPSILON])
    expect(() => preview({ ...sample, confidence })).toThrow()
  for (const mass of [0.5, -1, 2 ** 32, NaN, Infinity]) {
    expect(() => preview({ ...sample, supportMass: mass })).toThrow()
    expect(() => preview({ ...sample, conflictMass: mass })).toThrow()
  }
  expect(preview({ ...sample, confidence: -0 }).score).toBe(0)
})

test("capture own evidence fields once and reject hidden or inherited validity", () => {
  let reads = 0
  const dynamic = {
    ...sample,
    get validUntil() {
      reads++
      return reads === 1 ? at : at + 1
    },
  }
  expect(() => preview(dynamic)).toThrow()
  expect(reads).toBe(1)
  const hidden = Object.defineProperty({ ...sample }, "validUntil", { value: at })
  expect(() => preview(hidden)).toThrow()
  const inherited = { ...sample }
  Object.setPrototypeOf(inherited, { validFrom: at })
  expect(() => preview(inherited)).toThrow()
  const sparse: HypothesisEvidence[] = []
  sparse.length = 1
  Object.setPrototypeOf(sparse, [sample])
  expect(() => scoreHypothesis({ ...group, evidence: sparse })).toThrow()
  const unknown = { ...sample, pinned: true }
  expect(() => preview(unknown)).toThrow()
})

test("canonical order controls identity, output and f32 reduction without input mutation", () => {
  const b = { ...sample, id: "b" }
  const c = { ...sample, id: "c", confidence: 0.4 }
  const rows = Object.freeze([Object.freeze(c), sample, b])
  const result = scoreHypothesis({ ...group, at: 0, evidence: rows })
  expect(result.prototypeRecordIds).toStrictEqual(["a", "b", "c"])
  expect(result.id).toBe("fad988ea90556b68")
  expect(result.confidence).toBe(0.7333333492279053)
  expect(result.score).toBe(0.6769230365753174)
  expect(scoreHypothesis({ ...group, at: 0, evidence: [b, c, sample] })).toStrictEqual(result)
})

test("read the array length once, rejecting impossible lengths before grouping", () => {
  let reads = 0
  const evidence = new Proxy([sample], {
    get(target, key, receiver) {
      if (key === "length") return ++reads === 1 ? 1 : 0
      return Reflect.get(target, key, receiver)
    },
  })
  expect(scoreHypothesis({ ...group, evidence })).toStrictEqual(scoreHypothesis(group))
  expect(reads).toBe(1)
  for (const length of [-1, 0, 0.5, NaN, Infinity, 2 ** 32, "1"]) {
    const invalid = new Proxy([sample], {
      get(target, key, receiver) {
        if (key === "length") return length
        return Reflect.get(target, key, receiver)
      },
    })
    expect(() => scoreHypothesis({ ...group, evidence: invalid })).toThrow()
  }
})

test("an ID getter cannot remove or extend the expiry of the same row", () => {
  for (const mutate of ["drop", "extend"]) {
    const row = {
      ...sample,
      get id() {
        if (mutate === "drop") Reflect.deleteProperty(row, "validUntil")
        else row.validUntil = at + 1
        return "a"
      },
      validUntil: at,
    }
    expect(() => preview(row)).toThrow()
  }
})

test("validate hidden evidence boundaries before reading an accessor", () => {
  const row = {
    ...sample,
    get id() {
      Reflect.deleteProperty(this, "validUntil")
      return "a"
    },
  }
  Object.defineProperty(row, "validUntil", { value: at, configurable: true })
  expect(() => preview(row)).toThrow()
})
