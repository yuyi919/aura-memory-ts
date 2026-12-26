import { expect, test, vi } from "vite-plus/test"
import { DiscoveryRound } from "../src/index.ts"
import * as policies from "../src/policy-input.ts"
import { debt, discoveryInput } from "./discovery-input.ts"

test("one prior policy snapshot covers all withdrawals before rediscovery", () => {
  const input = discoveryInput(
    Array.from({ length: 32 }, (_, i) => [
      {
        id: "cause-" + i,
        content: "Migration proposal " + Math.floor(i / 2),
        tags: ["deploy-" + Math.floor(i / 2)],
        createdAt: 10,
        causedById: null,
      },
      {
        id: "effect-" + i,
        content: "Migration completed",
        tags: ["result"],
        createdAt: 10,
        causedById: "cause-" + i,
        metadataOutcome: "positive",
      },
    ]).flat(),
  )
  const first = new DiscoveryRound(input, debt)
  const retractions = first.policy.hints.map(({ id, key, namespace, lastUpdated }) => ({
    target: { id, key, namespace, lastUpdated },
    reason: "withdraw " + id,
  }))
  expect(retractions).toHaveLength(16)
  const read = vi.spyOn(policies, "readPolicyInput")
  try {
    const sibling = new DiscoveryRound(input, debt, first)
    const baseline = read.mock.calls.length
    expect(baseline).toBeGreaterThan(0)
    read.mockClear()
    const next = new DiscoveryRound({ ...input, retractions }, debt, first)
    expect(read.mock.calls.length).toBeLessThanOrEqual(baseline + 1)
    expect(next.policyRetractions()).toHaveLength(16)
    expect(next.policy.hints).toHaveLength(0)
    expect(next.causal.patterns).toStrictEqual(sibling.causal.patterns)
    expect(sibling.policy.hints).toHaveLength(16)
    expect(first.policyRetractions()).toStrictEqual([])
    const stale = retractions.at(-1)
    if (!stale) throw new Error("Missing withdrawal")
    let calls = 0
    expect(
      () =>
        new DiscoveryRound(
          { ...input, retractions: [...retractions, stale] },
          (round) => {
            calls++
            return debt(round)
          },
          first,
        ),
    ).toThrow()
    expect(calls).toBe(0)
    expect(first.policyRetractions()).toStrictEqual([])
  } finally {
    read.mockRestore()
  }
})
