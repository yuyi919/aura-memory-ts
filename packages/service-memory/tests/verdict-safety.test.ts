import { expect, test } from "vite-plus/test"
import {
  previewConsequence,
  previewRefutationClear,
  resolveBelief,
  type ScopedVerdict,
} from "../src/index.ts"

const scope = { namespace: "lab", beliefId: "gate" }
const current: ScopedVerdict = Object.freeze({ ...scope, worldVerdict: "EvidenceDebt" })
const refuted: ScopedVerdict = Object.freeze({ ...scope, worldVerdict: "Refuted" })
const success = Object.freeze({ ...scope, consequence: "SUPPORTS", trust: 1 })
const failure = Object.freeze({ ...scope, consequence: "REFUTES", trust: -1 })
const correction = { ...scope, reason: "The original observation was retracted" }

test("reject foreign evidence, even for a known ID, before reading the result", () => {
  for (const wrong of [
    { namespace: "other" },
    { namespace: "lab " },
    { beliefId: "another" },
    { beliefId: "belief:gate" },
  ]) {
    let reads = 0
    expect(() =>
      previewConsequence(current, {
        ...success,
        ...wrong,
        get consequence() {
          reads++
          return "SUPPORTS"
        },
      }),
    ).toThrow()
    expect(() => previewConsequence(current, { ...failure, ...wrong })).toThrow()
    expect(() =>
      previewRefutationClear(refuted, {
        ...correction,
        ...wrong,
        get reason() {
          reads++
          return "corrected"
        },
      }),
    ).toThrow()
    expect(reads).toBe(0)
  }
})

test("a positive word cannot override negative trust and vice versa", () => {
  for (const word of ["support", "supports", "supported", "success", "pass", "passed", "ok"]) {
    expect(() =>
      previewConsequence(current, {
        ...failure,
        consequence: "\u0085" + word.toUpperCase() + "\u3000",
      }),
    ).toThrow()
  }
  for (const word of ["refute", "refutes", "refuted", "failure", "fail", "failed", "panic"]) {
    expect(() =>
      previewConsequence(current, { ...success, consequence: "\u00a0" + word.toUpperCase() + " " }),
    ).toThrow()
  }
  expect(current.worldVerdict).toBe("EvidenceDebt")
})

test("repeated support and a lack of evidence cannot erase a refutation", () => {
  let state = previewConsequence(current, failure).next
  for (let i = 0; i < 100; i++) {
    const result = previewConsequence(
      state,
      i % 2 === 0 ? success : { ...success, consequence: "unchecked", trust: 0 },
    )
    expect(result.changed).toBe(false)
    state = result.next
  }
  expect(state).toStrictEqual(refuted)
  const reopened = previewRefutationClear(state, correction)
  expect(reopened).toStrictEqual({ next: current, changed: true, needsVerification: true })
  expect(previewConsequence(reopened.next, success).next.worldVerdict).toBe("Confirmed")
  expect(state).toStrictEqual(refuted)
})

test("consensus is independent of external verification", () => {
  const row = { ...scope, id: "a", createdAt: 0, confidence: 1, supportMass: 42, conflictMass: 0 }
  const { beliefId, ...evidence } = row
  const decision = resolveBelief({
    group: {
      ...scope,
      at: 0,
      evidence: [evidence, { ...evidence, id: "b", confidence: 0.1, supportMass: 0 }],
    },
    previous: null,
    contradictions: [{ left: "a", right: "b" }],
    opposingIds: [],
  })
  expect(decision.beliefId).toBe(beliefId)
  expect(decision.state).toBe("resolved")
  const unsupported = { ...success, score: decision.score }
  expect(() => previewConsequence(refuted, unsupported)).toThrow()
  expect(previewConsequence(refuted, success).next).toStrictEqual(refuted)
})

test("reject invalid identity, empty outcomes and invalid signed integers", () => {
  for (const text of ["", " \u0085", "\uFEFF", "\udc00"]) {
    expect(() => previewConsequence(current, { ...success, consequence: text })).toThrow()
    expect(() => previewRefutationClear(refuted, { ...correction, reason: text })).toThrow()
    expect(() =>
      previewConsequence({ ...current, namespace: text }, { ...success, namespace: text }),
    ).toThrow()
  }
  for (const id of ["", "a\0b", "\ud800"]) {
    expect(() =>
      previewConsequence({ ...current, beliefId: id }, { ...success, beliefId: id }),
    ).toThrow()
  }
  for (const trust of [NaN, Infinity, 2 ** 31, -(2 ** 31) - 1, 0.5]) {
    expect(() => previewConsequence(current, { ...success, trust })).toThrow()
  }
  const unknown = { ...success, links: { other: "gate" } }
  expect(() => previewConsequence(current, unknown)).toThrow()
})

test("read only own evidence once and keep the prior state immutable", () => {
  let reads = 0
  const event = {
    ...success,
    get namespace() {
      return ++reads === 1 ? "lab" : "elsewhere"
    },
  }
  const result = previewConsequence(current, event)
  expect(reads).toBe(1)
  expect(result.next.worldVerdict).toBe("Confirmed")
  expect(current.worldVerdict).toBe("EvidenceDebt")
  const hidden = Object.defineProperty({ ...failure }, "beliefId", { enumerable: false })
  expect(() => previewConsequence(current, hidden)).toThrow()
  const noId = { ...success }
  Reflect.deleteProperty(noId, "beliefId")
  Object.setPrototypeOf(noId, scope)
  expect(() => previewConsequence(current, noId)).toThrow()
})

test("capture the accessor itself even when its call property is shadowed", () => {
  function shadow<T extends object, K extends keyof T>(value: T, key: K, actual: T[K]) {
    const get = () => actual
    Object.defineProperty(get, "call", { value: () => value[key] })
    return Object.defineProperty({ ...value }, key, { get, enumerable: true })
  }

  const event = shadow({ ...scope, consequence: "ok", trust: 1 }, "namespace", "other")
  expect(event.namespace).toBe("other")
  expect(() => previewConsequence(current, event)).toThrow()
  const opposed = shadow({ ...scope, consequence: "ok", trust: 1 }, "trust", -1)
  expect(() => previewConsequence(current, opposed)).toThrow()
  expect(() => previewRefutationClear(refuted, shadow(correction, "reason", ""))).toThrow()
  expect(() => previewRefutationClear(refuted, shadow(correction, "beliefId", "x"))).toThrow()
})
