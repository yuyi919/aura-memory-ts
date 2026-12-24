import { expect, test } from "vite-plus/test"
import fixture from "../../../fixtures/golden/phase-1/lexical.json" with { type: "json" }
import { tieKey } from "../src/tie-key.ts"

test("Record::tie_key agrees with Rust across XXH3 short, medium and long inputs", () => {
  expect(fixture.tieKeys).toHaveLength(24)
  for (const { length, key } of fixture.tieKeys) {
    const text = Array.from({ length }, (_, i) => String.fromCharCode(33 + (i % 94))).join("")
    expect(tieKey(text), "UTF-8 bytes " + length).toBe(BigInt(key))
  }
})
