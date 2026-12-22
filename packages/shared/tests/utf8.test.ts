import { expect, test } from "vite-plus/test"
import { decodeUtf8, encodeUtf8 } from "../src/index.ts"

test("round-trips ASCII, CJK, and supplementary plane characters", () => {
  const samples = ["", "aura-memory", "你好，世界", "café naïve", "🚀🧠✨", "A你🚀é"]
  for (const sample of samples) {
    const encoded = encodeUtf8(sample)
    expect(decodeUtf8(encoded)).toBe(sample)
  }
  expect([...encodeUtf8("A你")]).toEqual([0x41, 0xe4, 0xbd, 0xa0])
  expect([...encodeUtf8("🚀")]).toEqual([0xf0, 0x9f, 0x9a, 0x80])
})

test("replaces invalid UTF-8 bytes and lone surrogates with U+FFFD", () => {
  expect(decodeUtf8(Uint8Array.from([0xff, 0x41]))).toBe("\uFFFDA")
  expect(decodeUtf8(encodeUtf8("\uD800"))).toBe("\uFFFD")
})
