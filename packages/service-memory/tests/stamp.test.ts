// @aura-aligned src/trust.rs
import corpus from "../../../fixtures/golden/phase-2/stamp.json" with { type: "json" }
import { expect, test } from "vite-plus/test"
import {
  formatWriteTime,
  getProvenance,
  inferVolatility,
  makeTaxonomy,
  sourceTrustSnapshot,
  sourceTypeForChannel,
  stampProvenance,
} from "../src/stamp.ts"
import { authoritySnapshot, isFutureTimestamp, trustDefaults } from "../src/trust.ts"

const ms = 1_700_000_000_125
const now = "2023-11-14T22:13:20.125+00:00"
const customTags = {
  stableTags: new Set(["stable", "both"]),
  volatileTags: new Set(["volatile", "both"]),
}
const customTrust = new Map([
  ["worker", 0.125],
  ["user-voice", 0.375],
])

test("replays all seven taxonomy sets, source weights and trust settings from Rust", () => {
  expect(corpus.cases).toHaveLength(70)
  expect(corpus.boundaries).toHaveLength(18)
  const taxonomy = Object.fromEntries(
    Object.entries(makeTaxonomy()).map(([key, value]) => [key, [...value].sort()]),
  )
  expect({
    ...taxonomy,
    ...trustDefaults,
    sourceTrust: Object.fromEntries(sourceTrustSnapshot()),
    sourceAuthority: Object.fromEntries(authoritySnapshot()),
  }).toStrictEqual(corpus.defaults)
})

test.each(corpus.cases)(
  "matches Rust channel, evidence, volatility and claim handling %#",
  ({ input, expected }) => {
    const { tags, custom } = input
    const channel = input.channel ?? undefined
    const taxonomy = makeTaxonomy(custom ? customTags : undefined)
    const trust = sourceTrustSnapshot(custom ? customTrust : undefined)
    const source = new Map<string, string>(Object.entries(input.metadata))
    const provenance = getProvenance(channel, trust, ms)
    expect(provenance.timestamp).toBe(now)
    expect({ ...provenance, timestamp: "@write" }).toStrictEqual(expected.provenance)
    expect(sourceTypeForChannel(channel)).toBe(expected.sourceType)
    expect(inferVolatility(tags, taxonomy)).toBe(expected.inferredVolatility)
    const { metadata } = stampProvenance(source, tags, channel, taxonomy, trust, ms)
    expect(Object.fromEntries(source)).toStrictEqual(input.metadata)
    const timestamp = expected.metadata.timestamp === "@write" ? now : expected.metadata.timestamp
    expect(Object.fromEntries(metadata)).toStrictEqual({ ...expected.metadata, timestamp })
  },
)

test.each(corpus.boundaries)(
  "matches chrono nanosecond comparison and RFC 3339 precision %#",
  ({ input, expected }) => {
    const millis = Number(input.ms)
    expect(Number.isSafeInteger(millis)).toBe(true)
    expect(String(millis)).toBe(input.ms)
    expect(formatWriteTime(millis)).toBe(expected.now)
    expect(isFutureTimestamp(input.value, millis)).toBe(expected.future)
    const { metadata } = stampProvenance(
      new Map([["timestamp", input.value]]),
      [],
      undefined,
      makeTaxonomy(),
      sourceTrustSnapshot(),
      millis,
    )
    expect(metadata.get("timestamp")).toBe(expected.future ? expected.now : input.value)
  },
)

test("stable takes precedence over volatile even when the first tag is volatile", () => {
  expect(inferVolatility(["cache", "contact"], makeTaxonomy())).toBe("stable")
  const custom = makeTaxonomy({ stableTags: new Set() })
  expect(inferVolatility(["cache", "contact"], custom)).toBe("volatile")
  expect(inferVolatility(["contact"], custom)).toBe("moderate")
})

test("whitespace and casing are specific to the field", () => {
  expect(sourceTypeForChannel("\u0085AgENT-worker\u3000")).toBe("inferred")
  expect(sourceTypeForChannel("Kit")).toBe("retrieved")
  expect(sourceTypeForChannel("uſer")).toBe("retrieved")
  expect(sourceTypeForChannel("agent" + " ".repeat(100_000) + "1")).toBe("retrieved")
  expect(sourceTypeForChannel("user-x\ny")).toBe("recorded")
  expect(getProvenance(" USER-x", sourceTrustSnapshot(), 0).verified).toBe(false)
})
