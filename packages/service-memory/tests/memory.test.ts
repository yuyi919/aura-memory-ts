import { expect, test } from "vite-plus/test"
import { Bm25Memory, createMemory } from "../src/index.ts"

const record = { id: "m1", namespace: "work", content: "aurora over the bay" }
const query = { namespace: "work", query: "aurora", limit: 10, at: 100 }

test("namespaces, duplicate rejection, snapshots and separate runtimes isolate writes", async () => {
  const a = createMemory(Bm25Memory)
  const b = createMemory(Bm25Memory)
  try {
    const input = { ...record }
    const saved = await a.remember(input)
    input.content = "changed"
    expect(Object.isFrozen(saved)).toBe(true)
    await a.remember({ ...record, namespace: "home", content: "aurora from home" })
    await expect(a.remember(input)).rejects.toMatchObject({ _tag: "StorageError" })
    expect((await a.recall(query)).map((hit) => hit.record)).toEqual([record])
    expect((await a.recall({ ...query, namespace: "home" }))[0]?.record.content).toBe(
      "aurora from home",
    )
    expect(await b.recall(query)).toEqual([])
    expect(await a.recall({ ...query, namespace: " work" })).toEqual([])
    expect(await a.contextCapsule({ ...query, query: "absent" }, 100)).toEqual({
      namespace: "work",
      tokenBudget: 100,
      entries: [],
      estimatedTokens: 0,
      omittedCount: 0,
    })
  } finally {
    await Promise.all([a.close(), b.close()])
  }
})

test("a duplicate race saves exactly once and invalid input never reaches storage", async () => {
  const memory = createMemory(Bm25Memory)
  try {
    await expect(memory.remember({ ...record, validUntil: NaN })).rejects.toMatchObject({
      _tag: "InputError",
    })
    const results = await Promise.allSettled([memory.remember(record), memory.remember(record)])
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1)
    expect(results.filter((result) => result.status === "rejected")).toMatchObject([
      { reason: { _tag: "StorageError" } },
    ])
    await expect(memory.contextCapsule(query, -1)).rejects.toMatchObject({ _tag: "InputError" })
    expect(await memory.recall(query)).toHaveLength(1)
  } finally {
    await memory.close()
  }
})

test("business time, limit and budget have separate scopes", async () => {
  const memory = createMemory(Bm25Memory)
  try {
    await memory.remember({ ...record, id: "z", validFrom: 100 })
    await memory.remember({ ...record, id: "expired", validUntil: 100 })
    await memory.remember({ ...record, id: "a", validFrom: 100, validUntil: 101 })
    const ids = async (at: number) =>
      (await memory.recall({ ...query, at })).map((hit) => hit.record.id)
    expect(await ids(99)).toEqual(["expired"])
    expect(await ids(100)).toEqual(["a", "z"])
    expect(await ids(101)).toEqual(["z"])
    const limited = { ...query, limit: 1 }
    expect(await memory.contextCapsule(limited, 24)).toMatchObject({ entries: [], omittedCount: 1 })
    expect(await memory.contextCapsule(limited, 100)).toMatchObject({
      entries: [{ id: "a" }],
      omittedCount: 0,
    })
  } finally {
    await memory.close()
  }
})
