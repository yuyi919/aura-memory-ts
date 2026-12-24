import { expect, test } from "vite-plus/test"
import type { Hit, MemoryRecord } from "../src/generated/memory.ts"
import golden from "../../../fixtures/golden/phase-2/guard.json" with { type: "json" }
import { effectiveSourceType, sourceGuard, type EvidenceOrigin } from "../src/guard.ts"

const retrieved = { sourceType: "retrieved" }
function candidate(
  id: string,
  origin: EvidenceOrigin = retrieved,
  tags: readonly string[] = ["x"],
  namespace = "lab",
) {
  return { record: { id, content: id, tags, namespace }, origin }
}

function collect(limit: number, pool: readonly ReturnType<typeof candidate>[]) {
  const origins = new Map<MemoryRecord, EvidenceOrigin>(
    pool.map(({ record, origin }) => [record, origin]),
  )
  const guard = sourceGuard((record) => origins.get(record) ?? {})
  const calls: number[] = []
  const hits: readonly Hit[] = Object.freeze(
    pool.map(({ record }, index) => ({ record, score: pool.length - index })),
  )
  const selected = guard.collect(limit, (count) => {
    calls.push(count)
    return hits.slice(0, count)
  })
  return { calls, ids: selected.map(({ record }) => record.id) }
}

const three = [candidate("a"), candidate("b"), candidate("c")]

test("two members per group and any number of first-hand hits require just one collection", () => {
  expect(
    collect(6, [
      candidate("a"),
      candidate("b"),
      candidate("c", { ...retrieved, channel: "news" }),
      candidate("d", {}),
      candidate("e", {}),
      candidate("f", {}),
      candidate("g", {}),
    ]),
  ).toStrictEqual({ calls: [6], ids: ["a", "b", "c", "d", "e", "f"] })
})

test("only a crowded list widens threefold and lets the fourth first-hand hit replace the third", () => {
  expect(collect(3, [...three, candidate("fact", {})])).toStrictEqual({
    calls: [3, 9],
    ids: ["a", "b", "fact"],
  })
})

test("different downgrades of recorded claims crowd the same group under the original label", () => {
  const tags = ["red", "blue"]
  expect(
    collect(3, [
      candidate("a", { relayedByModel: true }, tags),
      candidate("b", { sourceType: "recorded", claimCertainty: "speculative" }, ["blue", "red"]),
      candidate("c", { claimCertainty: "hearsay" }, tags),
      candidate("fact", { claimCertainty: "hedged" }, tags),
    ]),
  ).toStrictEqual({ calls: [3, 9], ids: ["a", "b", "fact"] })
})

test("surplus survives without a first-hand competitor inside the wider pool on the same topic", () => {
  for (const tail of [
    [],
    [
      candidate("foreign", {}, ["x"], "other"),
      candidate("duplicate", {}, ["x", "x"]),
      candidate("case", {}, ["X"]),
      candidate("relayed", { relayedByModel: true }),
      candidate("weak", { claimCertainty: "hearsay" }),
      candidate("other", { sourceType: "inferred" }),
      candidate("outside", {}),
    ],
  ]) {
    expect(collect(3, [...three, ...tail])).toStrictEqual({ calls: [3, 9], ids: ["a", "b", "c"] })
  }
})

test("each first-hand competitor displaces the last surplus member on that topic and appends in order", () => {
  const other = { ...retrieved, channel: "other" }
  const pool = [
    ...three,
    candidate("d", other),
    candidate("e", other),
    candidate("f", other),
    candidate("g", other),
  ]
  const extras = ["first", "second", "third", "fourth"].map((id) => candidate(id, {}))
  expect(collect(7, [...pool, ...extras.slice(0, 1)])).toStrictEqual({
    calls: [7, 21],
    ids: ["a", "b", "c", "d", "e", "f", "first"],
  })
  expect(collect(7, [...pool, ...extras])).toStrictEqual({
    calls: [7, 21],
    ids: ["a", "b", "d", "e", "first", "second", "third"],
  })
})

type Sample = EvidenceOrigin & {
  readonly id: string
  readonly score?: number
  readonly namespace?: string
  readonly tags?: readonly string[]
  readonly content?: string
  readonly repeat?: number
}

test("replay Rust effective source types and discounted f32 scores without reordering or mutating input", () => {
  expect(golden.cases).toHaveLength(10)
  for (const { name, input, expected } of golden.cases) {
    const origins = new Map<MemoryRecord, EvidenceOrigin>()
    const hits = input.flatMap((sample: Sample) => {
      const { id, score = 1, content = id, namespace = "lab", tags = [], repeat = 1 } = sample
      return Array.from({ length: repeat }, (_, i) => {
        const record = Object.freeze({
          id: i === 0 ? id : `${id}-${i}`,
          content,
          namespace,
          tags: Object.freeze([...tags]),
        })
        origins.set(record, sample)
        return Object.freeze({ record, score: Math.fround(score) })
      })
    })
    const origin = (record: MemoryRecord) => {
      const value = origins.get(record)
      if (!value) throw new Error("Missing fixture origin")
      return value
    }
    const result = sourceGuard(origin).discount(Object.freeze(hits))
    expect(
      result.map(({ record, score }) => [record.id, effectiveSourceType(origin(record)), score]),
      name,
    ).toStrictEqual(expected)
  }
})
