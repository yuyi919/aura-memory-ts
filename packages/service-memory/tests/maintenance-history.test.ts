import raw from "../../../fixtures/golden/phase-4/maintenance-history.json" with { type: "json" }
import { expect, test } from "vite-plus/test"
import {
  summarizeMaintenanceHistory,
  type MaintenanceHistoryReport,
  type MaintenanceHistoryInput,
  type ReflectionFinding,
} from "../src/index.ts"
import { readF32, f32Hex } from "./float-fixture.ts"

type RawInput = (typeof raw.cases)[number]["input"] | (typeof raw.observations)[number]["input"]

function historyInput({ cycles, limit }: RawInput): MaintenanceHistoryInput {
  const namespaces = new Set(["lab"])
  const rows = cycles.map(({ metrics: m, reflection }) => ({
    metrics: {
      ...m,
      beliefChurn: readF32(m.beliefChurn),
      feedbackNetConfidenceDelta: readF32(m.feedbackNetConfidenceDelta),
      feedbackNetVolatilityDelta: readF32(m.feedbackNetVolatilityDelta),
    },
    reflection: {
      ...reflection,
      findings: reflection.findings.map((f): ReflectionFinding => {
        const { severity } = f
        if (severity !== "low" && severity !== "medium" && severity !== "high")
          throw new Error("Invalid severity")
        namespaces.add(f.namespace)
        return { ...f, severity, score: readF32(f.score) }
      }),
    },
  }))
  return { namespaces: [...namespaces], cycles: rows, ...(limit === null ? {} : { limit }) }
}

function projectFinding(f: ReflectionFinding) {
  return { ...f, score: f32Hex(f.score) }
}
function historyBits({ trends: t, digest: d, recent }: MaintenanceHistoryReport) {
  return {
    trends: {
      ...t,
      avgBeliefChurn: f32Hex(t.avgBeliefChurn),
      avgCausalRejectionRate: f32Hex(t.avgCausalRejectionRate),
      avgPolicySuppressionRate: f32Hex(t.avgPolicySuppressionRate),
      avgCorrectionEvents: f32Hex(t.avgCorrectionEvents),
      recent: t.recent.map((s) => ({
        ...s,
        beliefChurn: f32Hex(s.beliefChurn),
        causalRejectionRate: f32Hex(s.causalRejectionRate),
        policySuppressionRate: f32Hex(s.policySuppressionRate),
        feedbackNetConfidenceDelta: f32Hex(s.feedbackNetConfidenceDelta),
        feedbackNetVolatilityDelta: f32Hex(s.feedbackNetVolatilityDelta),
      })),
    },
    digest: {
      ...d,
      kinds: d.kinds.map((k) => ({ ...k, avgScore: f32Hex(k.avgScore) })),
      topFindings: d.topFindings.map(projectFinding),
    },
    recent: recent.map((s) => ({ ...s, findings: s.findings.map(projectFinding) })),
  }
}
for (const { name, input, expected } of raw.cases) {
  test("Rust maintenance history " + name, () => {
    const result = summarizeMaintenanceHistory(historyInput(input))
    expect(historyBits(result)).toStrictEqual(expected)
  })
}

for (const { name, input, expected } of raw.observations) {
  test("UP-077 " + name, () => {
    const result = summarizeMaintenanceHistory(historyInput(input))
    const kinds = result.digest.kinds.map((k) => k.kind)
    if (name === "equal-kind-cutoff") {
      expect(expected).toStrictEqual([["a"], ["z"]])
      expect(kinds).toHaveLength(12)
      expect(kinds.at(-1)).toBe("a")
    } else {
      expect(expected).toStrictEqual([
        ["a", "z"],
        ["z", "a"],
      ])
      expect(kinds).toStrictEqual(["a", "z"])
    }
  })
}
