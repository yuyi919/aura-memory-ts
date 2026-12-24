import { Layer } from "effect"
import { expect, test } from "vite-plus/test"
import fixture from "../../../fixtures/golden/phase-1/memory.json" with { type: "json" }
import {
  createMemory,
  InMemoryStorage,
  MiniSearchAlgorithm,
  MiniSearchMemory,
} from "../src/index.ts"

// ADR 0007 tracks MiniSearch 7.3.0 independently. Never apply this tolerance to Rust.
const tolerance = 5e-13
const mini = Layer.merge(InMemoryStorage, MiniSearchAlgorithm)

test("MiniSearch keeps the original single hit but assigns a different score", async () => {
  const client = createMemory(mini)
  try {
    const sample = fixture.cases[0]
    if (!sample) throw new Error("missing upstream sample")
    const { id, namespace, content, query } = sample.input
    await client.remember({ id, namespace, content })
    const hits = await client.recall({ namespace, query, at: 1_700_000_000, limit: 1 })
    expect(hits.map((hit) => hit.record.id)).toEqual(sample.expected.ids)
    expect(Math.abs((hits[0]?.score ?? NaN) - 0.4315231086776713)).toBeLessThan(tolerance)
    expect(hits[0]?.score).not.toBe(sample.expected.scores[0])
  } finally {
    await client.close()
  }
})

test("MiniSearch reverses the Rust ranking and changes which record fits a one-hit request", async () => {
  const { input, expected } = fixture.ranking
  const { namespace, query, records } = input
  const client = createMemory(mini)
  try {
    for (const item of records) await client.remember({ namespace, ...item })
    const request = { namespace, query, at: 1_700_000_000, limit: 2 }
    const actual = await client.recall(request)
    expect(actual.map((hit) => hit.record.id)).toEqual(expected.ids.toReversed())
    expect(Math.abs((actual[0]?.score ?? NaN) - 0.3216822869870348)).toBeLessThan(tolerance)
    expect(Math.abs((actual[1]?.score ?? NaN) - 0.30007089555671695)).toBeLessThan(tolerance)
    const capsule = await client.contextCapsule({ ...request, limit: 1 }, 25)
    expect(capsule.entries.map((entry) => entry.content)).toEqual(["aurora aurora bay"])
  } finally {
    await client.close()
  }
})

test("explicit MiniSearchMemory preserves the old runtime ranking and exact identifiers", async () => {
  const client = createMemory(MiniSearchMemory)
  try {
    const { input, expected } = fixture.ranking
    const { namespace, query, records } = input
    for (const record of records) await client.remember({ namespace, ...record })
    const request = { namespace, query, at: 0, limit: 2 }
    expect((await client.recall(request)).map((hit) => hit.record.id)).toEqual(
      expected.ids.toReversed(),
    )
    await client.remember({ id: "exact", namespace, content: "ERR_AUTH_431" })
    await client.remember({ id: "other", namespace, content: "431" })
    await client.remember({ id: "expired", namespace, content: "ERR_AUTH_431", validUntil: 0 })
    await client.remember({ id: "exact", namespace: "private", content: "ERR_AUTH_431" })
    const hits = await client.recall({ ...request, query: "err_auth_431" })
    expect(hits.map(({ record }) => [record.namespace, record.id])).toEqual([[namespace, "exact"]])
  } finally {
    await client.close()
  }
})
