import { expect, test } from "vite-plus/test"
import { groupMaintenanceClaims, type EpistemicRecord, type ClaimWindow } from "../src/index.ts"
import golden from "../../../fixtures/golden/phase-4/claim-groups.json" with { type: "json" }
import { readF32 } from "./float-fixture.ts"

type ClaimsSource =
  | (typeof golden.cases)[number]["input"]
  | (typeof golden.observations)[number]["input"]
function fromRust({ namespace, at, records }: ClaimsSource): ClaimWindow {
  return {
    namespace,
    at,
    records: records
      .toReversed()
      .map(({ level, semanticType, strength, ...record }): EpistemicRecord => ({
        row: {
          graph: {
            record: { ...record, namespace },
            sourceType: "recorded",
            level,
            strength: readF32(strength),
            activationCount: 0,
            connections: [],
            connectionTypes: [],
          },
          pinned: false,
          supersededAt: null,
          archiveProtected: false,
        },
        semanticType,
        confidence: 1,
        volatility: 0,
        supportMass: 0,
        conflictMass: 0,
      })),
  }
}

for (const { name, input, expected } of golden.cases) {
  test("Rust maintenance claim membership " + name, () => {
    const groups = groupMaintenanceClaims(fromRust(input))
    expect(groups.map((item) => item.recordIds)).toStrictEqual(expected.groups)
    expect(new Set(groups.map((group) => group.key)).size).toBe(groups.length)
    for (const group of groups)
      expect(JSON.parse(group.key)).toStrictEqual([
        [input.namespace, group.semanticType, ...group.tags],
        group.recordIds,
      ])
  })
}

for (const { issue, name, input, expected } of golden.observations) {
  test(issue + " original claim identity " + name, () => {
    const window = fromRust(input)
    const groups = groupMaintenanceClaims(window)
    const members = groups.map((item) => item.recordIds)
    if (issue === "UP-098") {
      expect(expected.firstKeys).toStrictEqual(["ops:topic:fact#0", "ops:topic:fact#1"])
      expect(expected.groups).toStrictEqual([
        ["a", "b"],
        ["c", "d"],
      ])
      expect(members).toStrictEqual(expected.groups)
      expect(groups[0]?.key === groups[1]?.key).toBe(false)
      expect(
        groupMaintenanceClaims({ ...window, records: window.records.toReversed() }),
      ).toStrictEqual(groups)
      return
    }
    if (issue === "UP-067") {
      const split = name === "duplicate-drop"
      const key = name === "blank-only" ? "ops: :fact" : "ops:a,b,b:fact"
      expect(expected).toStrictEqual(
        split ? { firstKeys: [], groups: [] } : { firstKeys: [key], groups: [["a", "b"]] },
      )
      expect(members).toStrictEqual(split ? [["a", "b"]] : [])
      return
    }
    expect(issue).toBe("UP-097")
    if (name === "double-colon-skip") {
      expect(expected).toStrictEqual({ firstKeys: [], groups: [] })
      expect(members).toStrictEqual([["a", "b"]])
    } else {
      const key = name === "comma-collision" ? "ops:a,b:fact" : "ops:a:b:fact"
      expect(expected).toStrictEqual({ firstKeys: [key], groups: [["a", "b"]] })
      expect(members).toStrictEqual([])
    }
  })
}
