import { expect, test } from "vite-plus/test"
import projectionFaults from "../../../fixtures/golden/phase-4/learned-map-issues.json" with { type: "json" }
import { LearnedCanonicalMap, type LearnedEntry, type LearnedMapSnapshot } from "../src/index.ts"

const mapScope = "lab"
const mapConfig = { namespace: mapScope }
const carSeed = { namespace: mapScope, at: 123.25, pairs: [{ token: "CAR", canonical: "Auto" }] }
const baseEntry: LearnedEntry = {
  token: "car",
  canonical: "auto",
  observations: 1,
  confidence: Math.fround(0.8),
  source: "seed",
  discoveredAt: 123.25,
  lastConfirmed: 123.25,
}
const baseMapState: LearnedMapSnapshot = {
  namespace: mapScope,
  version: 1,
  entries: [baseEntry],
  lastCycle: 0,
  totalCycles: "0",
}

for (const { name, issue, input, expected } of projectionFaults.cases) {
  test("Learned projection correction " + name, () => {
    const { pairs, text, maxLearnedPairs } = input
    const map = new LearnedCanonicalMap({ ...mapConfig, maxLearnedPairs })
    const batch = { ...carSeed, pairs }
    if (issue === "UP-122") {
      const replacements = new Map([
        ["embedded token", "my auto carpet scar cargill auto-1."],
        ["unicode partial", "熊猫 犬 猫咪"],
        ["negative word", "settled unpaid"],
      ])
      expect(map.seed(batch)).toBe(expected.added)
      const corrected = map.project(mapScope, text)
      expect(corrected).toBe(replacements.get(name))
      expect(corrected === expected.text).toBe(false)
    } else if (issue === "UP-123" || issue === "UP-125") {
      expect(expected.added).toBe(pairs.length)
      expect(() => map.seed(batch)).toThrow()
      expect(map.projection(mapScope)).toStrictEqual([])
      expect(map.project(mapScope, text)).toBe(text)
    } else throw new Error("Unknown projection diagnostic")
  })
}

test("Apply each approved mapping once regardless of chain or cycle insertion order", () => {
  const pairs = [
    { token: "foo", canonical: "bar" },
    { token: "bar", canonical: "baz" },
    { token: "baz", canonical: "foo" },
  ]
  for (const order of [pairs, [...pairs].reverse()]) {
    const map = new LearnedCanonicalMap(mapConfig)
    map.seed({ ...carSeed, pairs: order })
    expect(map.project(mapScope, "Foo bar BAZ, food")).toBe("bar baz foo, food")
    expect(map.project(mapScope, "foo")).toBe("bar")
  }
})

test("A conflicting seed never replaces existing evidence or changes its time", () => {
  const map = new LearnedCanonicalMap(mapConfig)
  expect(map.seed(carSeed)).toBe(1)
  expect(map.seed({ ...carSeed, at: 150, pairs: [{ token: "Car", canonical: "train" }] })).toBe(0)
  expect(map.snapshot(mapScope)).toStrictEqual(baseMapState)
  expect(map.lookup(mapScope, "Car")).toBe(null)
  expect(map.lookup(mapScope, "car")).toBe("auto")
})

test("Failed batches are atomic even when a valid mapping comes first", () => {
  const map = new LearnedCanonicalMap({ ...mapConfig, maxLearnedPairs: 2 })
  map.seed(carSeed)
  for (const token of [
    "",
    "  ",
    "two words",
    "C++",
    "bad\0key",
    "\ud800",
    "two_words",
    "has\ttab",
  ]) {
    const left = { token: "cat", canonical: "feline" }
    for (const right of [
      { token, canonical: "dog" },
      { token: "dog", canonical: token },
    ]) {
      expect(() => map.seed({ ...carSeed, pairs: [left, right] })).toThrow()
    }
  }
  expect(() =>
    map.seed({
      ...carSeed,
      pairs: [
        { token: "cat", canonical: "feline" },
        { token: "dog", canonical: "hound" },
      ],
    }),
  ).toThrow()
  expect(map.snapshot(mapScope)).toStrictEqual(baseMapState)
})
test("A current snapshot disallows invalid or inherited scopes without partial reads", () => {
  const map = new LearnedCanonicalMap(mapConfig, baseMapState)
  for (const next of [
    { ...carSeed, at: -1 },
    { ...carSeed, at: 123.24 },
    { ...carSeed, namespace: "elsewhere" },
    { ...carSeed, at: NaN },
  ]) {
    expect(() => map.seed(next)).toThrow()
  }
  expect(() => map.lookup("elsewhere", "car")).toThrow()
  expect(() => map.project("elsewhere", "car")).toThrow()
  expect(() => map.snapshot("elsewhere")).toThrow()
  expect(() => map.projection("elsewhere")).toThrow()
  expect(() => map.project(mapScope, "\ud800")).toThrow()
  expect(() => map.lookup(mapScope, "\udfff")).toThrow()
  expect(map.snapshot(mapScope)).toStrictEqual(baseMapState)
})

test("Snapshot copies are immutable and independent of later seed batches", () => {
  const row = { ...baseEntry }
  const entries = [row]
  const map = new LearnedCanonicalMap(mapConfig, { ...baseMapState, entries })
  const copy = map.snapshot(mapScope)
  const projection = map.projection(mapScope)
  row.canonical = "wrong"
  entries.length = 0
  expect(Object.isFrozen(copy)).toBe(true)
  expect(Object.isFrozen(copy.entries)).toBe(true)
  expect(Object.isFrozen(copy.entries[0])).toBe(true)
  expect(Object.isFrozen(projection)).toBe(true)
  expect(Object.isFrozen(projection[0])).toBe(true)
  expect(map.project(mapScope, "CAR")).toBe("auto")
  map.seed({ ...carSeed, pairs: [{ token: "book", canonical: "volume" }] })
  expect(copy).toStrictEqual(baseMapState)
  expect(projection).toStrictEqual([{ token: "car", canonical: "auto" }])
  expect(map.projection(mapScope)).toHaveLength(2)
})

test("Snapshot validation covers raw f32, u32 counts, clocks, key uniqueness and sources", () => {
  const source = { ...baseEntry }
  for (const entry of [
    { ...source, canonical: "" },
    { ...source, token: "Car" },
    { ...source, canonical: "CAR" },
    { ...source, token: "\ud800" },
    { ...source, token: "car\0" },
    { ...source, canonical: "car" },
    { ...source, observations: 0 },
    { ...source, observations: 1.5 },
    { ...source, observations: 2 ** 32 },
    { ...source, discoveredAt: -1 },
    { ...source, lastConfirmed: 123 },
    { ...source, lastConfirmed: Infinity },
    { ...source, confidence: 1 + Number.EPSILON },
    { ...source, confidence: NaN },
    { ...source, confidence: -0.1 },
  ]) {
    expect(
      () => new LearnedCanonicalMap(mapConfig, { ...baseMapState, entries: [entry] }),
    ).toThrow()
  }
  for (const state of [
    { ...baseMapState, namespace: "lab2" },
    { ...baseMapState, lastCycle: 1 },
    { ...baseMapState, entries: [source, source] },
    { ...baseMapState, version: 2 },
    { ...baseMapState, totalCycles: "00" },
    { ...baseMapState, totalCycles: "-1" },
    { ...baseMapState, totalCycles: "18446744073709551616" },
  ]) {
    expect(() => new LearnedCanonicalMap(mapConfig, state)).toThrow()
  }
  expect(
    () => new LearnedCanonicalMap({ ...mapConfig, maxLearnedPairs: 0 }, baseMapState),
  ).toThrow()
  expect(() =>
    Reflect.construct(LearnedCanonicalMap, [
      mapConfig,
      { ...baseMapState, entries: [{ ...source, source: "invented" }] },
    ]),
  ).toThrow()
})

test("Nonseed history uses f32 inclusive thresholds and never rounds a u64 through Number", () => {
  const learned: LearnedEntry = {
    ...baseEntry,
    observations: 4294967295,
    confidence: 0.3,
    source: "dna_layer",
  }
  const previous = {
    ...baseMapState,
    entries: [learned],
    lastCycle: 124,
    totalCycles: "18446744073709551615",
  }
  const current = new LearnedCanonicalMap(mapConfig, previous)
  expect(current.lookup(mapScope, "car")).toBe("auto")
  expect(current.snapshot(mapScope)).toStrictEqual({
    ...previous,
    entries: [{ ...learned, confidence: Math.fround(0.3) }],
  })
  expect(
    new LearnedCanonicalMap({ ...mapConfig, minConfidence: 0.30000004 }, previous).lookup(
      mapScope,
      "car",
    ),
  ).toBe(null)
  expect(() => new LearnedCanonicalMap(mapConfig, { ...previous, lastCycle: 123 })).toThrow()
  expect(
    () => new LearnedCanonicalMap(mapConfig, { ...previous, lastCycle: 0, totalCycles: "0" }),
  ).toThrow()
  expect(() => current.seed({ ...carSeed, at: 123.9 })).toThrow()
})

test("Settings and nested data cannot silently bypass validation", () => {
  for (const settings of [
    { namespace: "" },
    { namespace: " " },
    { namespace: "\0" },
    { namespace: "lab", minConfidence: NaN },
    { ...mapConfig, maxLearnedPairs: 50001 },
    { ...mapConfig, maxLearnedPairs: 0.25 },
    { ...mapConfig, maxLearnedPairs: -1 },
    { ...mapConfig, minConfidence: Infinity },
    { ...mapConfig, minConfidence: -1 },
    { ...mapConfig, limit: 0 },
  ]) {
    expect(() => new LearnedCanonicalMap(settings)).toThrow()
  }
  const map = new LearnedCanonicalMap(mapConfig)
  let called = 0
  const pairs = [
    {
      get token() {
        called++
        return "ignored"
      },
      canonical: "replaced",
    },
  ]
  const sparse: typeof pairs = []
  sparse.length = 1
  expect(() => map.seed({ ...carSeed, pairs: sparse })).toThrow()
  expect(() => map.seed({ ...carSeed, pairs })).toThrow()
  const entry = {
    ...baseEntry,
    get confidence() {
      called++
      return 1
    },
  }
  expect(() => new LearnedCanonicalMap(mapConfig, { ...baseMapState, entries: [entry] })).toThrow()
  expect(called).toBe(0)
  expect(map.projection(mapScope)).toHaveLength(0)
})

test("Large repeated expansions fail explicitly and leave the map usable", () => {
  const map = new LearnedCanonicalMap(mapConfig)
  const canonical = "a".repeat(1025)
  map.seed({ ...carSeed, pairs: [{ token: "q", canonical }] })
  expect(map.project(mapScope, "q ".repeat(1024))).toBe((canonical + " ").repeat(1024))
  expect(() => map.project(mapScope, "q ".repeat(1025))).toThrow()
  expect(map.project(mapScope, "q")).toBe(canonical)
})

test("Separator handling preserves raw whitespace, punctuation, signs and decimal points", () => {
  const map = new LearnedCanonicalMap(mapConfig, baseMapState)
  const punctuation = Array.from({ length: 128 }, (_, n) => String.fromCharCode(n)).filter(
    (s) => /[^a-zA-Z\d]/u.test(s) && s > " " && s < "\u007f",
  )
  const separators = [...punctuation, "\t", "\u0085", "\u2000", "\r\n"]
  for (const sep of separators) {
    expect(map.project(mapScope, "Car" + sep + "car")).toBe("auto" + sep + "auto")
  }
  expect(map.project(mapScope, "Car\t-10.25   +3.5, 50%")).toBe("auto\t-10.25   +3.5, 50%")
  expect(map.project(mapScope, "car，car")).toBe("car，car")
})

test("Restore rejects an elevated seed even when the edited confidence is a valid f32", () => {
  const settings = { ...mapConfig, minConfidence: 0.9 }
  for (const confidence of [0.8, Math.fround(0.8)]) {
    const map = new LearnedCanonicalMap(settings, {
      ...baseMapState,
      entries: [{ ...baseEntry, confidence }],
    })
    expect(map.lookup(mapScope, "car")).toBe(null)
    expect(map.project(mapScope, "Car")).toBe("car")
    expect(map.snapshot(mapScope)).toStrictEqual(baseMapState)
  }
  for (const entry of [
    { ...baseEntry, confidence: 1 },
    { ...baseEntry, confidence: 0.7999999 },
    { ...baseEntry, observations: 2 },
    { ...baseEntry, lastConfirmed: 124 },
  ]) {
    for (const [totalCycles, lastCycle] of [
      ["0", 0],
      ["2", 129],
    ] as const) {
      expect(
        () =>
          new LearnedCanonicalMap(settings, {
            ...baseMapState,
            totalCycles,
            lastCycle,
            entries: [entry],
          }),
      ).toThrow()
    }
  }
})

test("Cycle evidence allows one confirmation per batch and at most one earlier seed", () => {
  const state = { ...baseMapState, totalCycles: "1", lastCycle: 150 }
  const learned: LearnedEntry = { ...baseEntry, source: "temporal" }
  for (const entry of [
    { ...learned, observations: 2 },
    { ...learned, lastConfirmed: 149 },
    learned,
    { ...learned, source: "multi_source" } satisfies LearnedEntry,
  ]) {
    expect(() => new LearnedCanonicalMap(mapConfig, { ...state, entries: [entry] })).toThrow()
  }
  const merged: LearnedEntry = {
    ...learned,
    source: "multi_source",
    observations: 2,
    lastConfirmed: 150,
    confidence: Math.fround(0.95),
  }
  const valid = { ...state, entries: [merged] }
  expect(new LearnedCanonicalMap(mapConfig, valid).snapshot(mapScope)).toStrictEqual(valid)
  expect(
    () =>
      new LearnedCanonicalMap(mapConfig, { ...state, entries: [{ ...merged, observations: 3 }] }),
  ).toThrow()
})
