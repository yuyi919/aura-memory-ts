import { test, expect } from "vite-plus/test"
import goldenPairs from "../../../fixtures/golden/phase-4/maintenance-pairs.json" with { type: "json" }
import { previewPostDiscovery } from "../src/index.ts"
import { countSignaturePairs, maintenancePairs } from "../src/maintenance-pairs.ts"
import { consolidationThreshold } from "../src/consolidation.ts"
import { consolidateMaintenance } from "../src/post-consolidation.ts"
import { maintenanceRow, postWindow, withGraph } from "./post-input.ts"

const at = 1_772_280_000
function rowId(i: number) {
  return String(i).padStart(6, "0")
}
for (const { name, input, expected } of goldenPairs.cases) {
  test("Rust maintenance pair count " + name, () => {
    expect(consolidationThreshold).toBe(goldenPairs.threshold)
    const rows = input.map((content, i) => maintenanceRow(rowId(i), content))
    const page = previewPostDiscovery(postWindow(...rows))
    const { checked, indexed } = maintenancePairs(input)
    expect(checked).toBe(expected.checked)
    expect(input.filter((text) => indexed.has(text))).toHaveLength(expected.indexed)
    expect(page.consolidation.checked).toBe(expected.checked)
  })
}

for (const { issue, records, text, materialized } of goldenPairs.observations) {
  test(issue + " repeated rows " + records, () => {
    const rows = Array.from({ length: records }, (_, i) => maintenanceRow(rowId(i), text))
    const { consolidation, records: kept } = previewPostDiscovery(postWindow(...rows))
    expect(consolidation.checked).toBe(materialized)
    expect(consolidation.mergedIds).toStrictEqual(
      rows.slice(1).map((r) => r.evidence.record.row.graph.record.id),
    )
    expect(kept).toHaveLength(1)
  })
}

for (const distinct of [true, false]) {
  test(
    "Deduplication work stays linear in same-content rows, distinct metadata = " + distinct,
    () => {
      let reads = 0
      const size = 256
      const rows = Array.from({ length: size }, (_, i) =>
        withGraph(maintenanceRow(rowId(i), "Repeated short"), (g) => ({
          ...g,
          get connections() {
            reads++
            return g.connections
          },
          record: {
            ...g.record,
            tags: distinct ? [rowId(i)] : [],
            get content() {
              reads++
              return g.record.content
            },
          },
        })),
      )
      const { consolidation } = consolidateMaintenance(postWindow(...rows), at, "scheduled-task")
      expect(consolidation.checked).toBe((size * (size - 1)) / 2)
      expect(consolidation.merged).toBe(distinct ? 0 : size - 1)
      expect(reads <= size * 32).toBe(true)
    },
  )
}

test("Interleaved classes preserve left-to-right order when winners change", () => {
  const rows = [0.2, 0.75, 0.9, 0.3, 0.1, 0.8].map((strength, i) =>
    withGraph(maintenanceRow(rowId(i), i % 2 === 0 ? "Staging" : "Deploy"), (g) => ({
      ...g,
      strength,
      activationCount: i,
    })),
  )
  const report = previewPostDiscovery(postWindow(...rows))
  expect(previewPostDiscovery(postWindow(...rows.reverse()))).toStrictEqual(report)
  expect(report.consolidation.checked).toBe(6)
  expect(report.consolidation.mergedIds).toStrictEqual([0, 3, 5, 4].map(rowId))
  expect(
    report.records.map(
      ({
        evidence: {
          record: {
            row: { graph },
          },
        },
      }) => [graph.record.id, graph.activationCount],
    ),
  ).toStrictEqual([
    [rowId(1), 9],
    [rowId(2), 6],
  ])
})

test("Prefix selection preserves a single common slot after nineteen earlier disagreements", () => {
  const groups = Array.from({ length: 12 }, (_, i) => ({
    signature: new Uint32Array(128).fill(i, 0, 19),
    size: 1,
  }))
  const outlier = { signature: new Uint32Array(128).fill(15, 0, 20), size: 1 }
  expect(countSignaturePairs(groups, 0)).toBe(66)
  const mixed = [outlier, ...groups]
  expect(countSignaturePairs(mixed, 66)).toBe(66)
  expect(() => countSignaturePairs(mixed, 65)).toThrow()
  expect(
    countSignaturePairs(
      groups.map((g) => ({ ...g, size: 100 })),
      0,
    ),
  ).toBe(719400)
})

test("Every exact prefix count agrees with exhaustive weighted Hamming comparisons in both orders", () => {
  let seed = 94
  function draw(max: number) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return (seed >>> 8) % max
  }
  for (const range of [1, 19, 20, 21, 31, 64, 128]) {
    for (let trial = 0; trial < 12; trial++) {
      const groups = Array.from({ length: 24 }, () => ({
        signature: Uint32Array.from({ length: 128 }, (_, i) =>
          i < range && draw(10) < (trial % 7) + 1 ? draw(9) : 0,
        ),
        size: draw(7) + 1,
      }))
      let expected = 0
      for (const [i, a] of groups.entries()) {
        expected += (a.size * (a.size - 1)) / 2
        for (const b of groups.slice(i + 1)) {
          const matches = a.signature.filter((v, k) => v === b.signature[k]).length
          if (matches >= 109) expected += a.size * b.size
        }
      }
      expect(countSignaturePairs(groups, 276)).toBe(expected)
      expect(countSignaturePairs(groups.reverse(), 276)).toBe(expected)
    }
  }
})

test("Signed zero and absent fields cannot collapse distinct evidence, mixed case or non-words", () => {
  const rows = [
    maintenanceRow("b", "aB"),
    maintenanceRow("c", "A_b"),
    maintenanceRow("d", "AB"),
    maintenanceRow("e", "✦"),
    maintenanceRow("f", "✦"),
  ]
  const a = maintenanceRow("a", "aB")
  const omitted = withGraph(maintenanceRow("g", "aB"), (g) => ({
    ...g,
    record: { id: "g", content: "aB", namespace: "ops", pinned: false },
  }))
  const page = previewPostDiscovery(postWindow({ ...a, activationVelocity: -0 }, ...rows, omitted))
  expect(page.consolidation.checked).toBe(6)
  expect(page.consolidation.merged).toBe(0)
  expect(page.records).toHaveLength(7)
})

test("A late activation overflow stops the whole preview without mutating either class", () => {
  const rows = ["alpha", "alpha", "beta", "beta"].map((text, i) =>
    withGraph(maintenanceRow(rowId(i), text), (g) => ({
      ...g,
      activationCount: i === 3 ? 0xffff_ffff : 2,
    })),
  )
  const before = JSON.stringify(rows)
  expect(() => previewPostDiscovery(postWindow(...rows))).toThrow()
  expect(JSON.stringify(rows)).toBe(before)
})

test("Class keys never consult inherited serialization hooks or collapse delimited tags", () => {
  const input = postWindow(
    ...[["a,b"], ["a", "b"], ["a,b"], ["a:1", "b"], [",", "b"]].map((tags, i) =>
      withGraph(maintenanceRow(rowId(i), "Orbit"), (g) => ({
        ...g,
        record: { ...g.record, tags },
      })),
    ),
  )
  expect(Object.hasOwn(Object.prototype, "toJSON")).toBe(false)
  const baseline = previewPostDiscovery(input)
  expect(baseline.consolidation.mergedIds).toStrictEqual([rowId(2)])
  let reads = 0
  let result
  try {
    Object.defineProperty(Object.prototype, "toJSON", {
      configurable: true,
      get() {
        reads++
        return () => []
      },
    })
    result = previewPostDiscovery(input)
  } finally {
    Reflect.deleteProperty(Object.prototype, "toJSON")
  }
  expect(reads).toBe(0)
  expect(result).toStrictEqual(baseline)
})

test("An inherited serializer cannot erase different tags before the safety check", () => {
  const input = postWindow(
    ...["a", "b"].map((id) =>
      withGraph(maintenanceRow(id, "Record"), (g) => ({
        ...g,
        record: { ...g.record, tags: ["tag-" + id] },
      })),
    ),
  )
  expect(Object.hasOwn(Object.prototype, "toJSON")).toBe(false)
  let result
  try {
    Object.defineProperty(Object.prototype, "toJSON", {
      configurable: true,
      value(this: unknown) {
        if (Array.isArray(this) && this[0] === "Record" && Array.isArray(this[1]))
          this[1].length = 0
        return this
      },
    })
    result = previewPostDiscovery(input)
  } finally {
    Reflect.deleteProperty(Object.prototype, "toJSON")
  }
  expect(result.consolidation.checked).toBe(1)
  expect(result.consolidation.merged).toBe(0)
  expect(result.records.map((r) => r.evidence.record.row.graph.record.tags)).toStrictEqual([
    ["tag-a"],
    ["tag-b"],
  ])
})
