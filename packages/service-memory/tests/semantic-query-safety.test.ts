import { Clock, Effect } from "effect"
import { expect, test } from "vite-plus/test"
import { SemanticEnhancer, SemanticSynonyms } from "../src/index.ts"
import { SdrEncoder } from "../src/sdr.ts"
import { clockAt } from "./clock.ts"

const midnight = Date.parse("2024-02-29T00:00:00Z")
const runQuery = (engine: SemanticEnhancer, text: string, offset = 0) =>
  Effect.runSync(
    engine.expandQuery(text, offset).pipe(Effect.provideService(Clock.Clock, clockAt(midnight))),
  )

test("a query with no additional terms retains the resolved SDR across both zones and sizes", () => {
  const engine = new SemanticEnhancer()
  for (const text of [
    "仓",
    "密钥",
    "newword",
    "\u0085𐐀\t中\t中\u0085",
    "\ufeffAB\ufeff",
    "today",
    "",
    " \n",
  ]) {
    const { resolved, additions, text: expanded } = runQuery(engine, text)
    expect(additions).toStrictEqual([])
    for (const encoder of [new SdrEncoder(), new SdrEncoder("lite")]) {
      for (const protectedZone of [true, false]) {
        expect([...encoder.encode(expanded, protectedZone)]).toStrictEqual([
          ...encoder.encode(resolved, protectedZone),
        ])
      }
    }
  }
  expect(runQuery(engine, "\u0085 X  x\tX\u0085").text).toBe("X  x\tX")
  expect(runQuery(engine, "\ufeffX\ufeff").text).toBe("\ufeffX\ufeff")
})

test("expand the original words, preserving their spelling and order and globally deduplicating extras", () => {
  const engine = new SemanticEnhancer()
  expect(engine.config).toStrictEqual({
    expandSynonyms: true,
    useConcepts: true,
    resolveTemporal: true,
    maxSynonymsPerWord: 5,
    maxConceptDepth: 3,
  })
  expect(runQuery(engine, "  CAR\tcar  Dog ")).toStrictEqual({
    resolved: "  CAR\tcar  Dog ",
    additions: [
      "auto",
      "automobile",
      "vehicle",
      "machine",
      "object",
      "mammal",
      "animal",
      "living_thing",
    ],
    text: "CAR\tcar  Dog auto automobile vehicle machine object mammal animal living_thing",
  })
  expect(runQuery(engine, "cAr auto Vehicle").additions).toStrictEqual([
    "automobile",
    "machine",
    "object",
  ])
  expect(runQuery(engine, "car,").additions).toStrictEqual([])
})

test("synonyms alone cannot introduce extra lookups or bypass per-word quotas", () => {
  const engine = new SemanticEnhancer({ maxSynonymsPerWord: 1 })
  engine.synonyms.addGroup(["a1", "b1", "c1"])
  engine.synonyms.addPair("b1", "d1")
  engine.concepts.addRelation("b1", "ancestor")
  engine.concepts.addRelation("a1", "category")
  engine.synonyms.addPair("category", "unrelated")
  expect(runQuery(engine, "a1").text).toBe("a1 b1 category")
  expect(runQuery(engine, "a1 B1").text).toBe("a1 B1 category ancestor")
  expect(runQuery(engine, "b1 a1").text).toBe("b1 a1 ancestor category")
})

test("multiword additions are atomic and skip existing phrases on whitespace boundaries", () => {
  const engine = new SemanticEnhancer()
  expect(runQuery(engine, "never").additions).toStrictEqual(["not ever"])
  expect(runQuery(engine, "NEVER not\tEVER").additions).toStrictEqual([])
  expect(runQuery(engine, "never knot ever").additions).toStrictEqual(["not ever"])
  engine.concepts.addRelation("never", "  NOT   EVER  ")
  expect(runQuery(engine, "NeVeR").text).toBe("NeVeR not ever")
})

test("resolve time before term lookup and consult the injected clock exactly once per execution", () => {
  let reads = 0
  const clock = { ...clockAt(0), currentTimeMillis: Effect.sync(() => midnight - 1 + reads++) }
  const engine = new SemanticEnhancer()
  engine.synonyms.addPair("2024-02-28", "leap-eve")
  engine.concepts.addRelation("2024-02-29", "leap-day")
  const program = engine.expandQuery("now").pipe(Effect.provideService(Clock.Clock, clock))
  expect(reads).toBe(0)
  expect(Effect.runSync(program).text).toBe("2024-02-28 leap-eve")
  expect(Effect.runSync(program).text).toBe("2024-02-29 leap-day")
  const untimed = new SemanticEnhancer({ resolveTemporal: false })
  expect(
    Effect.runSync(untimed.expandQuery("now").pipe(Effect.provideService(Clock.Clock, clock))).text,
  ).toBe("now currently presently")
  expect(reads).toBe(2)
  expect(runQuery(engine, "today", -1).text).toBe("2024-02-28 leap-eve")
})

test("configuration is captured once and vocabulary is local and read at execution", () => {
  let reads = 0
  const engine = new SemanticEnhancer({
    get maxConceptDepth() {
      return ++reads
    },
    maxSynonymsPerWord: 0,
  })
  expect(reads).toBe(1)
  expect(Object.isFrozen(engine.config)).toBe(true)
  expect(Reflect.set(engine.config, "maxConceptDepth", 3)).toBe(false)
  const pending = engine.expandQuery("car xy42")
  engine.concepts.addRelation("xy42", "z42")
  expect(Effect.runSync(pending).text).toBe("car xy42 automobile z42")
  expect(runQuery(new SemanticEnhancer(), "xy42").text).toBe("xy42")
  expect(reads).toBe(1)
})

test("either zero budget disables that source without rewriting the original text", () => {
  expect(runQuery(new SemanticEnhancer({ maxConceptDepth: 0 }), "Car").text).toBe(
    "Car auto automobile vehicle",
  )
  expect(runQuery(new SemanticEnhancer({ maxSynonymsPerWord: 0 }), "Car").text).toBe(
    "Car automobile vehicle machine object",
  )
  expect(
    runQuery(new SemanticEnhancer({ maxConceptDepth: 0, maxSynonymsPerWord: 0 }), "Car\tcar").text,
  ).toBe("Car\tcar")
  const vocabulary = new SemanticSynonyms([["a", "b", "c"]])
  expect(vocabulary.takeSynonyms("A", 0)).toStrictEqual([])
  expect(vocabulary.takeSynonyms("A", 1)).toStrictEqual(["b"])
  expect(() => vocabulary.takeSynonyms("a", -1)).toThrow()
  expect(() => vocabulary.takeSynonyms("\ud800", 0)).toThrow()
})

test("bad or hidden options cannot silently reactivate expansion", () => {
  const plain = { useConcepts: false }
  Object.setPrototypeOf(plain, null)
  expect(new SemanticEnhancer(plain).config.useConcepts).toBe(false)
  for (const options of [
    null,
    [],
    new Date(0),
    new Set(),
    new Map([["expandSynonyms", false]]),
    Object(false),
    { useConcepts: 0 },
    { expandSynonyms: null },
    { unknown: false },
    { resolveTemporal: undefined },
    Object.create({ useConcepts: false }),
    Object.defineProperty({}, "expandSynonyms", { value: false }),
  ]) {
    expect(() => Reflect.construct(SemanticEnhancer, [options])).toThrow()
  }
  for (const limit of [-1, 0.5, Infinity, Number.NaN, 2 ** 53]) {
    expect(() => new SemanticEnhancer({ maxConceptDepth: limit })).toThrow()
    expect(() => new SemanticEnhancer({ maxSynonymsPerWord: limit })).toThrow()
  }
})

test("invalid Unicode and clock input fail explicitly", () => {
  for (const resolveTemporal of [true, false]) {
    const engine = new SemanticEnhancer({ resolveTemporal })
    for (const bad of [
      engine.expandQuery("\ud800"),
      engine.expandQuery("car", 1440),
      engine.expandQuery("car", 0.5),
    ]) {
      expect(Effect.runSync(Effect.flip(bad))._tag).toBe("InputError")
    }
  }
  const invalid = new SemanticEnhancer()
    .expandQuery("today")
    .pipe(Effect.provideService(Clock.Clock, clockAt(Infinity)))
  expect(Effect.runSync(Effect.flip(invalid))._tag).toBe("InputError")
})
