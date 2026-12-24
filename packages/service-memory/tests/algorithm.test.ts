import { expect, test } from "vite-plus/test"
import { pack } from "../src/algorithm.ts"
import { rankBm25 as rank } from "../src/bm25.ts"

const request = { namespace: "team", query: "deploy", at: 10, limit: 10 }
const row = { id: "a", namespace: "team", content: "deploy today" }

test("rank scopes the corpus before computing statistics and honors [from, until)", () => {
  const active = { ...row, validFrom: 10, validUntil: 11 }
  const expected = rank([active], request)
  expect(expected).toHaveLength(1)
  expect(expected[0]?.record).toEqual(active)
  expect(expected[0]?.score).toBeGreaterThan(0)
  const rows = [
    { ...row, namespace: "other", content: "deploy deploy" },
    { ...row, id: "expired", validUntil: 10 },
    { ...row, id: "future", validFrom: 11 },
    { ...row, id: "hidden", namespace: "other", content: "not here" },
    active,
  ]
  expect(rank(rows, request)).toEqual(expected)
  expect(rank([active], { ...request, at: 11 })).toEqual([])
  expect(rank([], request)).toEqual([])
})

test("exact terms preserve identifiers and repeated terms do not change a score", () => {
  const rows = [
    { ...row, content: "deploy ERR_AUTH_431" },
    { ...row, id: "b", content: "deploy 431" },
    { ...row, id: "c", content: "今天吃苹果" },
  ]
  const search = (query: string) => rank(rows, { ...request, query })
  expect(search("err_auth_431").map((hit) => hit.record.id)).toEqual(["a"])
  expect(search("DEPLOY deploy deploy")).toEqual(search("deploy"))
  expect(search("431")).toEqual(search("431, 431"))
  expect(search("今天吃苹果").map((hit) => hit.record.id)).toEqual(["c"])
  expect(search("苹果")).toEqual([])
  expect(search("!...")).toEqual([])
})

test("rank uses descending score then ascending ID for equal content before applying limit", () => {
  const records = Object.freeze([
    { ...row, id: "z" },
    row,
    { ...row, id: "0", content: "deploy on a very long day" },
  ])
  const result = rank(records, request)
  expect(result.map((hit) => hit.record.id)).toEqual(["a", "z", "0"])
  expect(result[0]?.score).toBe(result[1]?.score)
  expect(result[0]?.score).toBeGreaterThan(result[2]?.score ?? Infinity)
  expect(rank(records.toReversed(), { ...request, limit: 1 })).toEqual(result.slice(0, 1))
})

test("pack charges overhead per record and never mutates the recalled content", () => {
  const record = Object.freeze({ ...row, content: "🌌".repeat(37) })
  const hits = Object.freeze([
    { record: { ...row, id: "b", content: "okay" }, score: 2 },
    { record, score: 1 },
  ])
  expect(pack(hits, "team", 41)).toEqual({
    namespace: "team",
    tokenBudget: 41,
    estimatedTokens: 17,
    omittedCount: 1,
    entries: [{ id: "b", content: "okay", estimatedTokens: 17, truncated: false }],
  })
  const capsule = pack(hits, "team", 42)
  expect(capsule.entries[1]).toEqual({
    id: "a",
    content: "🌌".repeat(35) + "…",
    estimatedTokens: 25,
    truncated: true,
  })
  expect(capsule.estimatedTokens).toBe(42)
  expect(capsule.omittedCount).toBe(0)
  expect(record.content).toBe("🌌".repeat(37))
  expect(pack(hits, "team", 43).entries[1]?.truncated).toBe(false)
})

test("empty documents do not affect scoring and the packer rejects foreign hits", () => {
  const hit = { record: { ...row, namespace: "other" }, score: 1 }
  expect(rank([row, { ...row, id: "blank", content: "!..." }], request)).toEqual(
    rank([row], request),
  )
  expect(() => pack([hit], "team", 100)).toThrow()
})

test("rank excludes nonfinite business times from replacement storage before indexing", () => {
  const malformed = [
    { ...row, id: "nan-start", validFrom: NaN },
    { ...row, id: "nan-end", validUntil: NaN },
    { ...row, id: "inf-start", validFrom: -Infinity },
    { ...row, id: "inf-end", validUntil: Infinity },
  ]
  expect(rank([row, ...malformed], request)).toEqual(rank([row], request))
  expect(rank([row], { ...request, at: NaN })).toEqual([])
})
