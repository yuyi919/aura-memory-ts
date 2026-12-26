import { expect, test } from "vite-plus/test"
import {
  buildMaintenanceReflection,
  summarizeMaintenanceHistory,
  type ReflectionInput,
  type ReflectionSummary,
} from "../src/index.ts"
import raw from "../../../fixtures/golden/phase-4/maintenance-reflection.json" with { type: "json" }
import { readF32, f32Hex } from "./float-fixture.ts"

type SourceInput = (typeof raw.cases)[number]["input"] | (typeof raw.observations)[number]["input"]
function fromRust({ schedule, clusters, metrics }: SourceInput): ReflectionInput {
  return {
    schedule: {
      ...schedule,
      tasks: schedule.tasks.map((t) => ({
        ...t,
        salience: readF32(t.salience),
        strength: readF32(t.strength),
      })),
    },
    clusters: clusters.map((c) => ({
      ...c,
      avgStability: readF32(c.avgStability),
      avgVolatility: readF32(c.avgVolatility),
      totalConflictMass: readF32(c.totalConflictMass),
      maxConflictMass: readF32(c.maxConflictMass),
    })),
    metrics: metrics.map((m) => ({
      ...m,
      beliefChurn: readF32(m.beliefChurn),
      feedbackNetConfidenceDelta: readF32(m.feedbackNetConfidenceDelta),
      feedbackNetVolatilityDelta: readF32(m.feedbackNetVolatilityDelta),
      cycleTimeMs: m.cycleTimeMs === "-0" ? -0 : Number(m.cycleTimeMs),
    })),
  }
}

function asBits(summary: ReflectionSummary) {
  return { ...summary, findings: summary.findings.map((f) => ({ ...f, score: f32Hex(f.score) })) }
}

for (const { name, input, expected } of raw.cases) {
  test("Rust reflection summary " + name, () => {
    const request = fromRust(input)
    const result = buildMaintenanceReflection(request)
    expect(asBits(result.summary)).toStrictEqual(expected)
    const metrics = request.metrics.at(-1)
    if (!metrics) throw new Error("Missing current cycle")
    const history = summarizeMaintenanceHistory({
      namespaces: [request.schedule.namespace],
      cycles: [{ metrics, reflection: result.summary }],
    })
    expect(history.digest.totalFindings).toBe(expected.findings.length)
  })
}
for (const { name, input, expected } of raw.observations) {
  test("UP-083 preserve project scope " + name, () => {
    const request = fromRust(input)
    const { namespace } = request.schedule
    const result = buildMaintenanceReflection(request)
    const metrics = request.metrics.at(-1)
    if (!metrics) throw new Error("Missing current cycle")
    expect(
      expected.findings.filter((f) => f.kind === "trend_tension").map((f) => f.namespace),
    ).toStrictEqual(["default"])
    expect(asBits(result.summary)).toStrictEqual({
      ...expected,
      findings: expected.findings.map((f) =>
        f.kind === "trend_tension" ? { ...f, namespace } : f,
      ),
    })
    const history = summarizeMaintenanceHistory({
      namespaces: [namespace],
      cycles: [{ metrics, reflection: result.summary }],
    })
    expect(history.digest.namespaces).toStrictEqual([namespace])
  })
}
