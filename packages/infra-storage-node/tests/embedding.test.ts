import { mkdtempDisposableSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Layer, Option } from "effect"
import { expect, test } from "vite-plus/test"
import { createMemory, LLM, withEmbeddings } from "@aura-memory/service-memory"
import { sqliteStorage } from "@aura-memory/infra-storage-node"

test("the explicit embedding layer never backfills stored text or persists vectors", async () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), "aura-vector-"))
  const path = join(dir.path, "memory.sqlite")
  const calls: string[] = []
  const llm = Layer.succeed(LLM, {
    embed: (text, kind) =>
      Effect.sync(() => {
        calls.push(kind + "/" + text)
        return Option.some([1, 0])
      }),
  })
  function open(pushdown: boolean) {
    const providers = Layer.merge(sqliteStorage(path, { pushdown }), llm)
    const memory = createMemory(withEmbeddings("embedding_only").pipe(Layer.provide(providers)))
    return { ...memory, [Symbol.asyncDispose]: memory.close }
  }
  const row = { namespace: "lab", id: "a", content: "x" }
  const request = { namespace: "lab", limit: 2, query: "🪐", at: 100 }
  {
    await using direct = open(true)
    await direct.remember(row)
    expect(await direct.recall(request)).toEqual([])
    expect((await direct.recall({ ...request, query: "x" }))[0]?.record).toStrictEqual(row)
  }
  {
    await using memory = open(false)
    expect(await memory.recall(request)).toEqual([])
    expect(calls).toEqual([])
    const next = { ...row, id: "b", content: "y" }
    await memory.remember(next)
    expect(await memory.recall(request)).toStrictEqual([{ record: next, score: 1 }])
    expect(calls).toEqual(["document/y", "query/🪐"])
  }
  await using reopened = open(false)
  expect(await reopened.recall(request)).toEqual([])
  expect((await reopened.recall({ ...request, query: "y" }))[0]?.record.id).toBe("b")
  expect(calls).toEqual(["document/y", "query/🪐"])
})
