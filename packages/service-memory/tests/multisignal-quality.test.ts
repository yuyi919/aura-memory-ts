import { Effect, Layer } from "effect"
import { expect, test } from "vite-plus/test"
import {
  Bm25Memory,
  createMemory,
  MemoryLive,
  MultiSignalAlgorithm,
  MultiSignalMemory,
  Storage,
} from "@aura-memory/service-memory"
import golden from "../../../fixtures/golden/phase-2/multisignal.json" with { type: "json" }
import { compareMultiSignal } from "../evaluation/compare.ts"

test("packed multi-signal Layer matches Rust and documents relevance wins and losses", async () => {
  const { documents, queries, bm25, multi, changed } = await compareMultiSignal()
  expect([documents, queries]).toEqual([40, 21])
  expect(multi.rows.map((r) => r.id)).toEqual(golden.cases.map((c) => c.input.id))
  expect(
    multi.rows.map(({ ids, scores }) => ids.map((id, i) => ({ id, score: scores[i] }))),
  ).toStrictEqual(golden.cases.map((row) => row.expected.fused))
  expect(multi.rows.flatMap((row) => row.ids)).toHaveLength(63)
  expect([bm25.direct, multi.direct]).toEqual([15, 17])
  const tolerance = 1e-12 // Rounded aggregate metrics only. All Rust hits above use exact equality.
  expect(Math.abs(multi.recall - 0.8571428571428571)).toBeLessThan(tolerance)
  expect(Math.abs(multi.ndcg - 0.8464267114547445)).toBeLessThan(tolerance)
  expect(changed).toEqual({
    first: ["q04", "q05", "q07", "q08", "q10", "q12"],
    members: ["q01", "q02", "q05", "q06", "q09", "q11", "q12", "q15", "q16"],
    orderOnly: ["q04", "q07", "q08", "q10", "q17"],
    capsule: ["q04", "q05", "q06", "q07", "q08", "q10", "q12"],
  })
  for (const [id, answer, extra] of [
    ["q05", "m10", "m35"],
    ["q12", "m06", "m30"],
  ] as const) {
    expect(bm25.rows.find((row) => row.id === id)?.ids).toEqual([])
    const result = multi.rows.find((row) => row.id === id)
    expect(result?.top1).toBe(1)
    // The direct answer and one irrelevant record fit in the 64-token capsule.
    expect(result?.entries).toEqual([answer, extra])
  }
  expect(
    multi.rows.filter((row, i) => row.top1 < (bm25.rows[i]?.top1 ?? 0)).map((row) => row.id),
  ).toEqual(["q07", "q10"])
  expect(
    multi.rows.filter((row, i) => row.ndcg < (bm25.rows[i]?.ndcg ?? 0)).map((row) => row.id),
  ).toEqual(["q01", "q07", "q10", "q15"])
})

const request = { namespace: "lab", at: 10, query: "离线草稿保留多久", limit: 3 }
const record = { id: "same", namespace: "lab", content: "离线草稿保留 14 天。" }

test("new writes, time boundaries and clients stay isolated while the default stays lexical", async () => {
  expect(MemoryLive).toBe(Bm25Memory)
  const multi = createMemory(MultiSignalMemory)
  const other = createMemory(MultiSignalMemory)
  const baseline = createMemory()
  try {
    await baseline.remember(record)
    expect(await baseline.recall(request)).toEqual([])
    expect(await multi.recall(request)).toEqual([])
    await multi.remember({ ...record, validFrom: 10, validUntil: 11 })
    expect((await multi.recall(request)).map((h) => h.record.id)).toEqual(["same"])
    expect(await multi.recall({ ...request, at: 11 })).toEqual([])
    expect(await other.recall(request)).toEqual([])
    await other.remember({ ...record, content: "🌌!" })
    expect((await other.recall({ ...request, query: "🌌!" }))[0]?.record.content).toBe("🌌!")
    expect((await multi.contextCapsule(request, 64)).entries[0]?.content).toBe(record.content)
    await multi.remember({ ...record, id: "latest", content: request.query })
    expect((await multi.recall({ ...request, limit: 1 })).map((h) => h.record.id)).toEqual([
      "latest",
    ])
  } finally {
    await Promise.all([baseline.close(), multi.close(), other.close()])
  }
})

test("search remains authoritative and a read-only backend rejects duplicate visible IDs", async () => {
  const store = { save: Effect.succeed, read: () => Effect.succeed([record, record]) }
  const custom = Layer.succeed(Storage, { ...store, search: () => Effect.succeed([]) })
  const direct = createMemory(Layer.merge(custom, MultiSignalAlgorithm))
  const fallback = createMemory(Layer.merge(Layer.succeed(Storage, store), MultiSignalAlgorithm))
  try {
    expect(await direct.recall(request)).toEqual([])
    expect((await direct.contextCapsule(request, 64)).entries).toEqual([])
    await expect(fallback.recall(request)).rejects.toMatchObject({ _tag: "AlgorithmError" })
  } finally {
    await Promise.all([direct.close(), fallback.close()])
  }
})
