import { Effect, Layer } from "effect"
import { expect, test } from "vite-plus/test"
import {
  Bm25Algorithm,
  createMemory,
  decodeRecord,
  MultiSignalMemory,
  Storage,
} from "../src/index.ts"
import ingress from "../../../fixtures/golden/phase-2/tag-ingress.json" with { type: "json" }
import golden from "../../../fixtures/golden/phase-2/tags.json" with { type: "json" }
import type { Hit } from "../src/generated/memory.ts"
import { createMultiSignalSearch } from "../src/multisignal.ts"

const row = { namespace: "lab", id: "one", content: "x" }
const request = { namespace: "lab", query: "route", limit: 2, at: 100 }

test("a tag-only match reaches recall and the capsule without changing default BM25", async () => {
  const multi = createMemory(MultiSignalMemory)
  const normal = createMemory()
  try {
    const tags = ["route", "a", "a", "", "NUL\0", "CASE"]
    const original = { ...row, tags: [...tags] }
    const saved = await multi.remember({ ...row, tags })
    await normal.remember({ ...row, tags })
    tags[0] = "other"
    expect(saved).toStrictEqual(original)
    expect(Object.isFrozen(saved.tags)).toBe(true)
    const hits = await multi.recall(request)
    expect(hits).toStrictEqual([{ record: original, score: 1 }])
    expect(Object.isFrozen(hits[0]?.record.tags)).toBe(true)
    const capsule = await multi.contextCapsule(request, 25)
    expect(capsule.entries.map((entry) => entry.content)).toEqual(["x"])
    expect(await normal.recall(request)).toEqual([])
    expect((await normal.recall({ ...request, query: "x" }))[0]?.record).toStrictEqual(original)
  } finally {
    await multi.close()
    await normal.close()
  }
})

test("tags come from current visible rows even when the ID and content stay unchanged", () => {
  const search = createMultiSignalSearch()
  const tags = ["route"]
  const a = { ...row, tags, validUntil: 101 }
  const b = { ...row, validFrom: 101 }
  const c = { ...row, namespace: "elsewhere", tags: ["other"] }
  const rows = [a, b, c]
  expect(search(rows, request).fused.map((h) => h.record)).toEqual([a])
  expect(search(rows, { ...request, namespace: c.namespace }).fused).toEqual([])
  expect(search(rows, { ...request, at: 101 }).fused).toEqual([])
  tags[0] = "other"
  expect(search(rows, request).fused).toEqual([])
  tags.push("route")
  expect(search(rows, request).fused.map((h) => h.record)).toEqual([a])
})

test("invalid tag shapes and malformed scalars fail decoding, including pushed hits", async () => {
  const bad = [
    null,
    undefined,
    2,
    "route",
    {},
    [1],
    [true],
    [null],
    ["\ud800"],
    ["\udfff"],
    Array(1),
  ]
  for (const tags of bad) expect(() => Effect.runSync(decodeRecord({ ...row, tags }))).toThrow()
  const source = { ...row, tags: ["\udfff"] }
  const host = Layer.succeed(Storage, {
    save: Effect.succeed,
    search: () => Effect.succeed([{ record: source, score: 1 }]),
  })
  const memory = createMemory(Layer.merge(host, Bm25Algorithm))
  try {
    await expect(memory.recall(request)).rejects.toMatchObject({ _tag: "StorageError" })
  } finally {
    await memory.close()
  }
})

test("external tag permissions match Rust without rejecting stored consequence metadata", async () => {
  expect(ingress.cases).toHaveLength(10)
  let writes = 0
  const store = Layer.succeed(Storage, {
    save: (record) => {
      writes++
      return Effect.succeed(record)
    },
    read: () => Effect.succeed([]),
  })
  const memory = createMemory(Layer.merge(store, Bm25Algorithm))
  try {
    for (const { input, expected } of ingress.cases) {
      const record = { ...input, namespace: ingress.namespace }
      expect(Effect.runSync(decodeRecord(record))).toStrictEqual(record)
      const before = writes
      if (expected.accepted) {
        const stored = await memory.remember(record)
        expect(stored.tags).toStrictEqual(expected.tags)
        expect(writes).toBe(before + 1)
      } else {
        await expect(memory.remember(record)).rejects.toMatchObject({
          _tag: "InputError",
          reason: expected.error,
        })
        expect(writes).toBe(before)
      }
    }
    expect(writes).toBe(5)
  } finally {
    await memory.close()
  }
})

test("all four signal lists and the page match the Rust collectors and equal RRF", async () => {
  expect(golden.cases).toHaveLength(18)
  expect(golden.cases.flatMap((c) => c.expected.tags)).toHaveLength(34)
  expect(golden.cases.flatMap((c) => c.expected.fused)).toHaveLength(44)
  const pairs = (hits: readonly Hit[]) =>
    hits.map(({ record, score }) => ({ id: record.id, score }))
  const search = createMultiSignalSearch()
  const { namespace, limit } = golden
  const rows = golden.documents.map((record) => ({ ...record, namespace }))
  const memory = createMemory(MultiSignalMemory)
  try {
    for (const record of rows) await memory.remember(record)
    for (const { input, expected } of golden.cases) {
      const q = { namespace, query: input.query, limit, at: 100 }
      const { sdr, bm25, ngram, tags, fused } = search(rows, q)
      expect(
        {
          sdr: pairs(sdr),
          bm25: pairs(bm25),
          ngram: pairs(ngram),
          tags: pairs(tags),
          fused: pairs(fused),
        },
        input.id,
      ).toStrictEqual(expected)
      expect(pairs(await memory.recall(q)), input.id).toStrictEqual(expected.fused)
    }
  } finally {
    await memory.close()
  }
})

test("the union counts case aliases outside the query once, without folding the numerator", () => {
  const search = createMultiSignalSearch()
  const result = search([{ ...row, tags: ["route", "Route", "more", "More", "MORE"] }], request)
  expect(result.tags.map((hit) => hit.score)).toStrictEqual([0.5])
})
