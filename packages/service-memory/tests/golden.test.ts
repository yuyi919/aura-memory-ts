import { expect, test } from "vite-plus/test"
import fixture from "../../../fixtures/golden/phase-1/memory.json" with { type: "json" }
import { Bm25Memory, createMemory } from "../src/index.ts"

test("the Rust fixture keeps all three budget boundaries", () => {
  expect(fixture.schemaVersion).toBe(1)
  expect(fixture.cases.map(({ input }) => input.tokenBudget)).toEqual([24, 25, 26])
})

for (const { name, input, expected } of fixture.cases) {
  test("replays upstream " + name, async () => {
    const memory = createMemory(Bm25Memory)
    try {
      const { id, namespace, content, query, tokenBudget } = input
      const request = { namespace, query, at: 1_700_000_000, limit: 1 }
      await memory.remember({ id, namespace, content })
      const hits = await memory.recall(request)
      expect(hits.map((hit) => hit.record.id)).toEqual(expected.ids)
      expect(expected.scores).toEqual([0.28768211603164673])
      expect(hits.map((hit) => hit.score)).toEqual(expected.scores)
      const capsule = await memory.contextCapsule(request, tokenBudget)
      expect(capsule.estimatedTokens).toBe(expected.estimatedTokens)
      expect(capsule.estimatedTokens).toBeLessThanOrEqual(tokenBudget)
      expect(capsule.omittedCount).toBe(expected.omittedCount)
      expect(
        capsule.entries.map(({ id, content, estimatedTokens }) => ({
          id,
          content,
          estimatedTokens,
        })),
      ).toEqual(expected.entries)
      expect(capsule.entries.some((entry) => entry.truncated)).toBe(tokenBudget === 25)
      expect((await memory.recall(request))[0]?.record.content).toBe(content)
    } finally {
      await memory.close()
    }
  })
}

test("Rust order determines the selected capsule when limit is one", async () => {
  const { input, expected } = fixture.ranking
  const { namespace, query, records } = input
  const memory = createMemory(Bm25Memory)
  try {
    for (const item of records) await memory.remember({ namespace, ...item })
    const request = { namespace, query, at: 1_700_000_000, limit: 2 }
    const actual = await memory.recall(request)
    expect(expected.ids).toEqual(["000000000001", "000000000002"])
    expect(expected.scores).toEqual([0.22920429706573486, 0.2197849452495575])
    expect(actual.map((hit) => hit.record.id)).toEqual(expected.ids)
    expect(actual.map((hit) => hit.score)).toEqual(expected.scores)
    const capsule = await memory.contextCapsule({ ...request, limit: 1 }, 25)
    expect(capsule.entries.map((entry) => entry.content)).toEqual(["aurora"])
  } finally {
    await memory.close()
  }
})
