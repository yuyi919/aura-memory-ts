import golden from "../../../fixtures/golden/phase-3/maintenance-decay.json" with { type: "json" }
import { expect, test } from "vite-plus/test"
import { previewMemoryDecay, type DecayRecord } from "../src/index.ts"
import { makeTaxonomy } from "../src/stamp.ts"

for (const { name, input, expected } of golden.cases) {
  test("Rust decay stage — " + name, () => {
    const { archiveProtectedTags } = makeTaxonomy(
      name === "custom-taxonomy" ? { archiveProtectedTags: new Set(["vault"]) } : {},
    )
    let rows: readonly DecayRecord[] = input.records
    for (const { graph, archiveProtected } of rows)
      expect((graph.record.tags ?? []).some((tag) => archiveProtectedTags.has(tag))).toBe(
        archiveProtected,
      )
    expect(input.steps).toHaveLength(expected.length)
    for (const [index, enabled] of input.steps.entries()) {
      const result = previewMemoryDecay(input.namespace, rows, enabled)
      expect(result).toStrictEqual(expected[index])
      if (enabled) expect(previewMemoryDecay(input.namespace, rows)).toStrictEqual(result)
      rows = result.records
    }
  })
}
