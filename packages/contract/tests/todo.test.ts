import { Schema } from "effect"
import { expect, test } from "vite-plus/test"
import { Title, Todos } from "../src/index.ts"
test("rejects empty titles and malformed rows at the boundary", () => {
  const valid = Schema.is(Title)
  expect(valid(" \t")).toBe(false)
  expect(valid("x".repeat(120))).toBe(true)
  expect(valid("x".repeat(121))).toBe(false)
  expect(Schema.is(Todos)([{ id: "1", title: "A", completed: 1 }])).toBe(false)
})
