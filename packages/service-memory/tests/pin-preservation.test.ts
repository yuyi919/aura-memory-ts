import { Effect } from "effect"
import { expect, test } from "vite-plus/test"
import {
  createMemory,
  MemoryLive,
  remember,
  makeMaintenanceGraph,
  previewMemoryDecay,
  type GraphRecord,
  type MemoryRecord,
} from "../src/index.ts"

const base = { namespace: "lab", id: "row", content: "orchard" }
const query = { namespace: base.namespace, query: base.content, limit: 1, at: 1 }

function row(record: MemoryRecord, level: number): GraphRecord {
  return {
    record,
    level,
    strength: 0.01,
    activationCount: 0,
    sourceType: "recorded",
    connections: [],
    connectionTypes: [],
  }
}

test("omitted, false and true stay distinct across save, recall and reconstructed graphs at every level", async () => {
  for (const setting of [{}, { pinned: false }, { pinned: true }]) {
    const memory = createMemory()
    const input = { ...base, ...setting }
    try {
      const saved = await memory.remember(input)
      expect(saved).toStrictEqual(input)
      const found = (await memory.recall(query))[0]?.record
      expect(found).toStrictEqual(input)
      if (!found) throw new Error("missing saved record")
      for (const level of [1, 2, 3, 4]) {
        const graph = makeMaintenanceGraph("lab", [row(found, level)], () => Effect.void)
        const reopened = makeMaintenanceGraph("lab", graph.snapshot().records, () => Effect.void)
        expect(reopened.snapshot().records[0]?.record).toStrictEqual(input)
      }
    } finally {
      await memory.close()
    }
  }
})

test("decay will not silently override an explicit pin or unpin, even in preview-only mode", () => {
  for (const pinned of [false, true]) {
    const graph = row({ ...base, pinned }, 3)
    const activity = { graph, pinned, archiveProtected: false, supersededAt: null }
    expect(previewMemoryDecay("lab", [activity]).archived).toBe(pinned ? 0 : 1)
    for (const enabled of [false, true])
      expect(() => previewMemoryDecay("lab", [{ ...activity, pinned: !pinned }], enabled)).toThrow()
  }
})

test("only an explicit boolean can set a pin", async () => {
  const memory = createMemory()
  try {
    const inherited = { ...base, __proto__: { pinned: false } }
    for (const input of [
      ...[0, 1, null, "false", undefined].map((pinned) => ({ ...base, pinned })),
      inherited,
    ]) {
      await expect(Reflect.apply(memory.remember, memory, [input])).rejects.toMatchObject({
        _tag: "InputError",
      })
    }
    expect(await memory.recall(query)).toStrictEqual([])
    expect(() => makeMaintenanceGraph("lab", [row(inherited, 2)], () => Effect.void)).toThrow()
  } finally {
    await memory.close()
  }
})

test("a deferred remember uses the caller's original identity, tags and pin", async () => {
  const input = { ...base, pinned: true, tags: ["original"] }
  const pending = remember(input)
  input.id = "other"
  input.namespace = "other"
  input.pinned = false
  input.tags[0] = "changed"
  expect(await Effect.runPromise(Effect.provide(pending, MemoryLive))).toStrictEqual({
    ...base,
    pinned: true,
    tags: ["original"],
  })
})
