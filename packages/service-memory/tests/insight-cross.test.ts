// @aura-aligned src/insights.rs
import crossing from "../../../fixtures/golden/phase-4/insight-cross.json" with { type: "json" }
import { expect, test } from "vite-plus/test"
import { detectCrossDomainInsights, detectInsights, type InsightReport } from "../src/index.ts"
import { insightInput } from "./insight-input.ts"

function expectComplete(report: InsightReport) {
  for (const { checked, complete } of [
    report.serendipity,
    report.knowledgeGaps,
    report.decisions,
  ]) {
    expect(complete).toBe(true)
    expect(Number.isInteger(checked) && checked >= 0 && checked <= 5000).toBe(true)
  }
}
for (const { name, input, expected } of crossing.cases) {
  test("Rust cross-domain " + name, () => {
    const window = insightInput(input)
    const report = detectCrossDomainInsights(window)
    expectComplete(report)
    expect(report.insights).toStrictEqual(expected)
    expect(
      detectCrossDomainInsights({ ...window, records: window.records.toReversed() }),
    ).toStrictEqual(report)
  })
}
for (const { name, input, expected } of crossing.all) {
  test("Rust three-phase insights " + name, () => {
    const window = insightInput(input)
    const report = detectInsights(window)
    expectComplete(report)
    expect(report.insights).toStrictEqual(expected)
    expect(detectInsights({ ...window, records: window.records.toReversed() })).toStrictEqual(
      report,
    )
  })
}
