import { expect, test } from "vite-plus/test"
import windowOracle from "../../../fixtures/golden/phase-4/causal-window.json" with { type: "json" }
import {
  extractCausalEdges,
  type CausalLinks,
  type CausalRecord,
  type CausalWindow,
} from "../src/index.ts"

function timed(id: string, createdAt: number): CausalRecord {
  return {
    namespace: "one",
    id,
    createdAt,
    content: id,
    semanticType: "event",
    strength: 0.5,
    tags: [],
  }
}
function relations(recordId: string, ids: readonly string[], parent?: string): CausalLinks {
  return {
    namespace: "one",
    recordId,
    ...(parent === undefined ? {} : { causedById: parent }),
    connections: [],
    connectionTypes: ids.map((id) => ({ id, kind: "causal" })),
  }
}
function budget(count: number, explicit: number): CausalWindow {
  const links: CausalLinks[] = []
  const records = Array.from({ length: count }, (_, i) => timed("r" + i, i))
  let remaining = explicit
  for (let i = 0; i < count && remaining > 0; i++) {
    const peers: string[] = []
    for (let j = i + 1; j < count && remaining > 0; j++, remaining--) peers.push("r" + j)
    links.push(relations("r" + i, peers))
  }
  expect(remaining).toBe(0)
  return { namespace: "one", records, links }
}

for (const { name, input, expected, issue } of windowOracle.cases) {
  test("raw discovery " + issue + " " + name, () => {
    if (input.count !== undefined && input.explicit !== undefined) {
      expect(issue).toBe("UP-045")
      const group = budget(input.count, input.explicit)
      expect(expected.explicitCount).toBe(input.explicit)
      expect(expected.omittedTemporalEdges).toBe(0)
      if (input.explicit > 5000) {
        expect(expected.total).toBe(5050)
        expect(() => extractCausalEdges(group)).toThrow()
        return
      }
      expect(expected.total).toBe(5000 + input.explicit)
      const result = extractCausalEdges(group)
      const pairs = 16 * input.count - 136
      expect(result.pairsConsidered).toBe(pairs)
      expect(result.pairsSkippedByBudget).toBe((input.count * (input.count - 1)) / 2 - pairs)
      const dropped = input.count === 322 ? (input.explicit === 22 ? 22 : 16) : 0
      expect(result.omittedTemporalEdges).toBe(dropped)
      expect(result.edges).toHaveLength(Math.min(5000, pairs))
      expect(result.explicitCount).toBe(input.explicit)
      expect(result.temporalCount).toBe(result.edges.length - input.explicit)
      if (input.mode === "NearbySuccessors") {
        const unchecked = input.count === 322 && input.explicit === 0 ? 16 : 0
        expect(expected.pairsConsidered).toBe(pairs - unchecked)
        expect(result.pairsSkippedByBudget).toBe(expected.pairsSkippedByBudget)
      }
      return
    }
    if (input.pairs && input.at !== undefined) {
      expect(issue).toBe("UP-046")
      expect(expected.explicitCount).toBe(1)
      const records: CausalRecord[] = [],
        links: CausalLinks[] = []
      for (const [cause, effect] of input.pairs) {
        if (!cause || !effect) throw new Error("Invalid pair")
        records.push(timed(cause, input.at), timed(effect, input.at))
        links.push(relations(effect, [], cause))
      }
      const result = extractCausalEdges({ namespace: "one", records, links })
      expect(result.edges.map(({ support }) => [support.causeId, support.effectId])).toStrictEqual([
        ["a", "b→c"],
        ["a→b", "c"],
      ])
      return
    }
    if (input.causeTime === undefined || input.effectTime === undefined)
      throw new Error("Unknown observation")
    expect(issue).toBe("UP-047")
    expect(expected.total).toBe(2)
    expect(expected.temporalCount).toBe(input.typed ? 0 : 1)
    const records = [timed("a", input.causeTime), timed("b", input.effectTime)]
    const links = [
      relations("a", input.typed ? ["b"] : []),
      relations("b", input.typed ? ["a"] : [], input.parent ? "a" : undefined),
    ]
    const result = extractCausalEdges({ namespace: "one", records, links })
    expect(result.ambiguousPairs).toBe(input.parent ? 0 : 1)
    expect(result.edges.map((row) => row.support)).toStrictEqual(
      input.parent ? [{ causeId: "a", effectId: "b", explicit: true }] : [],
    )
  })
}
