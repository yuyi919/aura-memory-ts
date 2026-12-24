import { Effect } from "effect"
import { expect, test } from "vite-plus/test"
import { decodeRecord, decodeQuery, decodeBudget } from "../src/index.ts"

const record = { id: "001", namespace: "work", content: "meeting" }
const query = { namespace: "work", query: "meeting", limit: 10, at: 0 }
const read = (value: unknown) => Effect.runSync(decodeRecord(value))
const search = (value: unknown) => Effect.runSync(decodeQuery(value))
const budget = (value: unknown) => Effect.runSync(decodeBudget(value))

test("records accept optional finite Unix seconds and reject empty or reversed intervals", () => {
  for (const window of [
    {},
    { validFrom: -3.5 },
    { validUntil: 0 },
    { validFrom: 0, validUntil: 1 },
  ]) {
    expect(read({ ...record, ...window })).toEqual({ ...record, ...window })
  }
  for (const validFrom of [1, 2])
    expect(() => read({ ...record, validFrom, validUntil: 1 })).toThrow()
  for (const value of [undefined, null, NaN, Infinity, -Infinity, "0"]) {
    expect(() => read({ ...record, validFrom: value })).toThrow()
    expect(() => read({ ...record, validUntil: value })).toThrow()
    expect(() => search({ ...query, at: value })).toThrow()
  }
})

test("invalid Unicode, blank fields and unexpected client data are rejected", () => {
  for (const value of ["", " \t", "\u0085", "\uFEFF", "\ud800", "\udfff", undefined, null]) {
    for (const key of ["id", "namespace", "content"]) {
      expect(() => read({ ...record, [key]: value })).toThrow()
    }
    for (const key of ["namespace", "query"]) {
      expect(() => search({ ...query, [key]: value })).toThrow()
    }
  }
  expect(() => read({ ...record, confidence: 1 })).toThrow()
  expect(() => search({ ...query, filter: "none" })).toThrow()
  expect(read({ ...record, content: "  🌌  " }).content).toBe("  🌌  ")
})

test("limits and token budgets must be integers within the supported bounds", () => {
  for (const limit of [1, 100]) expect(search({ ...query, limit }).limit).toBe(limit)
  for (const value of [1, 32768]) expect(budget(value)).toBe(value)
  for (const value of [0, -1, 1.1, NaN, Infinity, null, undefined, "1"]) {
    expect(() => search({ ...query, limit: value })).toThrow()
    expect(() => budget(value)).toThrow()
  }
  expect(() => search({ ...query, limit: 101 })).toThrow()
  expect(() => budget(32769)).toThrow()
})
