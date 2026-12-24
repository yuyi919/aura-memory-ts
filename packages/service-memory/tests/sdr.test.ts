import { expect, test } from "vite-plus/test"
import fixture from "../../../fixtures/golden/phase-2/sdr.json" with { type: "json" }
import { SdrEncoder, tanimoto } from "../src/sdr.ts"

function unpack(bits: number[] | string, start: number): Uint16Array {
  if (typeof bits !== "string") return Uint16Array.from(bits)
  const positions: number[] = []
  for (const digit of bits) {
    const nibble = Number.parseInt(digit, 16)
    for (let bit = 0; bit < 4; bit++) {
      if ((nibble & (1 << bit)) !== 0) positions.push(start + bit)
    }
    start += 4
  }
  return Uint16Array.from(positions)
}

test("SDR encoding v2 replays both zones and exact Rust f32 Tanimoto scores", () => {
  expect(fixture.encodingVersion).toBe(2)
  expect(fixture.cases).toHaveLength(14)
  for (const { name, input, expected } of fixture.cases) {
    const encoder = input.lite ? new SdrEncoder("lite") : new SdrEncoder()
    const query = encoder.query(input.text)
    const boundary = input.lite ? 1024 : 4096
    const general = unpack(expected.general, boundary)
    const identity = unpack(expected.protected, 0)
    expect(query.general, name).toStrictEqual(general)
    expect(query.protected, name).toStrictEqual(identity)
    expect(query.all, name).toStrictEqual(Uint16Array.from([...identity, ...general]))
    expect(encoder.encode(input.text), name).toStrictEqual(general)
    expect(encoder.encode(input.text, true), name).toStrictEqual(identity)
    expect(encoder.similarity(query, encoder.encode(input.record)), name).toBe(
      expected.generalScore,
    )
    expect(encoder.similarity(query, encoder.encode(input.record, true)), name).toBe(
      expected.protectedScore,
    )
    expect(tanimoto(general, identity), name).toBe(0)
  }
})

test("cap on ranks precedes deduplication of collisions in both zones", () => {
  const text = Array.from({ length: 1000 }, (_, i) => String.fromCodePoint(0x4e00 + i)).join("")
  for (const mode of ["full", "lite"] as const) {
    const encoder = new SdrEncoder(mode)
    const boundary = mode === "full" ? 4096 : 1024
    const query = encoder.query(text)
    expect(query.protected.length).toBeLessThan(boundary / 8)
    expect(query.general.length).toBeLessThan((15 * boundary) / 8)
    expect(query.protected.every((bit) => bit < boundary)).toBe(true)
    expect(query.general.every((bit) => bit >= boundary && bit < boundary * 16)).toBe(true)
    expect(query.all).toStrictEqual(Uint16Array.from(new Set(query.all)).sort())
    expect(encoder.similarity(query, query.protected)).toBe(1)
    expect(encoder.similarity(query, query.general)).toBe(1)
  }
})
