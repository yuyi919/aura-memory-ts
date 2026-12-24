import { expect, test } from "vite-plus/test"
import { scoreTop3 } from "../evaluation/metrics.ts"

const labels = { direct: ["answer"], supporting: ["evidence"] }

test("empty results stay in the denominator and rank four cannot improve the metrics", () => {
  const zero = { top1: 0, recall: 0, ndcg: 0 }
  expect(scoreTop3([], labels)).toEqual(zero)
  expect(scoreTop3(["x", "y", "z", "answer"], labels)).toEqual(zero)
})

test("direct answers carry three times the gain of supporting evidence", () => {
  expect(scoreTop3(["answer", "evidence"], labels)).toEqual({ top1: 1, recall: 1, ndcg: 1 })
  const scores = scoreTop3(["evidence", "other", "answer"], labels)
  expect(scores.top1).toBe(0)
  expect(scores.recall).toBe(1)
  const tolerance = 1e-12
  expect(Math.abs(scores.ndcg - 2.5 / (3 + 1 / Math.log2(3)))).toBeLessThan(tolerance)
})

test("the ideal ranking includes missed answers and recall counts all labels", () => {
  const scores = scoreTop3(["a"], { direct: ["a", "b"], supporting: ["c", "d"] })
  expect(scores.top1).toBe(1)
  expect(scores.recall).toBe(0.25)
  expect(scores.ndcg).toBe(3 / (3 + 3 / Math.log2(3) + 0.5))
})

test("repeated results, overlapping grades and queries without a direct answer fail", () => {
  expect(() => scoreTop3(["answer", "answer"], labels)).toThrow()
  expect(() => scoreTop3([], { direct: ["x"], supporting: ["x"] })).toThrow()
  expect(() => scoreTop3([], { direct: [], supporting: ["x"] })).toThrow()
})
