import golden from "../../../fixtures/golden/phase-3/inspection.json" with { type: "json" }
import { Schema } from "effect"
import { expect, test } from "vite-plus/test"
import { BeliefInspectionInput as InspectionInput } from "../src/generated/memory.ts"
import { inspectBeliefs } from "../src/index.ts"

for (const { name, input, expected } of golden.cases) {
  test("Rust instability summary and contradiction clusters — " + name, () => {
    const snapshot = Schema.decodeUnknownSync(InspectionInput)(input)
    const report = inspectBeliefs(snapshot)
    expect(report).toStrictEqual(expected)
    if (
      ["negative-zero", "positive-then-negative-zero", "negative-then-positive-zero"].includes(name)
    ) {
      expect(report.summary.avgVolatility).toBe(0)
      const cluster = report.clusters[0]
      expect(cluster?.avgVolatility).toBe(name === "negative-zero" ? -0 : 0)
      expect(cluster?.totalConflictMass).toBe(name === "negative-zero" ? -0 : 0)
      expect(cluster?.maxConflictMass).toBe(name === "negative-then-positive-zero" ? 0 : -0)
    }
    expect(
      inspectBeliefs({
        ...snapshot,
        beliefs: snapshot.beliefs.toReversed(),
        records: snapshot.records.toReversed(),
      }),
    ).toStrictEqual(expected)
  })
}
