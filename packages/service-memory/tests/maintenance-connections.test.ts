import { expect, test } from "vite-plus/test"
import { discoverCrossConnections, type ConnectionWindow } from "../src/index.ts"
import { compareUtf8 } from "../src/lexical.ts"
import raw from "../../../fixtures/golden/phase-4/maintenance-connections.json" with { type: "json" }
import { readF32 } from "./float-fixture.ts"

type Source = (typeof raw.cases)[number]["input"] | (typeof raw.observations)[number]["input"]
function pathInput(input: Source): ConnectionWindow {
  return {
    ...input,
    records: input.records.toReversed().map((row) => ({
      ...row,
      strength: readF32(row.strength),
      connections: row.connections
        .toReversed()
        .map((edge) => ({ id: edge.id, weight: readF32(edge.weight) })),
    })),
  }
}

for (const { name, input, expected } of raw.cases) {
  test("Rust indirect connections " + name, () => {
    const found = discoverCrossConnections(pathInput(input))
    expect(found.map((item) => item.message).sort(compareUtf8)).toStrictEqual(expected.messages)
  })
}

const abc = "A ← B → C (indirect connection)"
const abd = "A ← B → D (indirect connection)"
const choices = new Map([
  ["eleven-starts", [[], [abc]]],
  ["limited-start", [[abc], ["C ← B → A (indirect connection)"]]],
  ["limited-target", [[abc], [abd]]],
  ["limited-via", [[abd], ["A ← C → D (indirect connection)"]]],
])

for (const { name, input, issue, expected } of raw.observations) {
  test(issue + " original indirect connections " + name, () => {
    const config = pathInput(input)
    const result = discoverCrossConnections(config)
    expect(result).toHaveLength(1)
    expect(
      discoverCrossConnections({ ...config, records: config.records.toReversed() }),
    ).toStrictEqual(result)
    if (issue === "UP-094") {
      expect(expected.outcomes).toStrictEqual(choices.get(name))
      expect(result[0]?.message).toBe(name === "limited-via" ? abd : abc)
      expect(result[0]?.sourceId).toBe("A")
      expect(result[0]?.viaId).toBe("B")
      expect(result[0]?.targetId).toBe(name === "limited-via" ? "D" : "C")
    } else {
      expect(issue).toBe("UP-095")
      expect(expected.outcomes).toStrictEqual([["A ← B → C (indirect connection)"]])
      expect(result[0]?.message).toBe("A → B → C (indirect connection)")
    }
  })
}
