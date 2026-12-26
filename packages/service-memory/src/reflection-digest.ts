import type { ReflectionDigest, ReflectionFinding, ReflectionSummary } from "./generated/memory.ts"
import { compareUtf8 } from "./lexical.ts"
import { finiteF32 } from "./maintenance-metrics.ts"

// @aura-source src/maintenance_service.rs:L73-L76
export const findingLimit = 6

// @aura-source src/maintenance_service.rs:L994-L1082
export function summarizeReflections(history: readonly ReflectionSummary[]): ReflectionDigest {
  const counts = new Map<string, { count: number; high: number; sum: number }>()
  const frequency = new Map<string, number>()
  const findings: ReflectionFinding[] = []
  let highSeverityFindings = 0
  for (const entry of history)
    for (const finding of entry.findings) {
      const { kind, namespace, score, severity } = finding
      const row = counts.get(kind) ?? { count: 0, high: 0, sum: 0 }
      row.count++
      if (severity === "high") {
        row.high++
        highSeverityFindings++
      }
      row.sum = finiteF32(row.sum + score)
      counts.set(kind, row)
      frequency.set(namespace, (frequency.get(namespace) ?? 0) + 1)
      findings.push(finding)
    }
  // @aura-issue UP-077 (docs/references/upstream-issues.md#up-077)
  const kinds = [...counts]
    .map(([kind, { count, high, sum }]) => ({
      kind,
      count,
      highSeverityCount: high,
      avgScore: finiteF32(sum / count),
    }))
    .sort(
      (a, b) =>
        b.highSeverityCount - a.highSeverityCount ||
        b.count - a.count ||
        b.avgScore - a.avgScore ||
        compareUtf8(a.kind, b.kind),
    )
    .slice(0, 12)
  const namespaces = [...frequency]
    .sort(([a, x], [b, y]) => y - x || compareUtf8(a, b))
    .slice(0, 8)
    .map(([namespace]) => namespace)
  const topFindings = findings
    .sort((a, b) => b.score - a.score || compareUtf8(a.title, b.title))
    .slice(0, findingLimit)
    .map((f) => ({ ...f, relatedIds: [...f.relatedIds] }))
  const latest = history.at(-1)
  return {
    summaryCount: history.length,
    totalFindings: findings.length,
    highSeverityFindings,
    latestTimestamp: latest?.timestamp ?? "",
    latestDominantPhase: latest?.dominantPhase ?? "",
    kinds,
    namespaces,
    topFindings,
  }
}
