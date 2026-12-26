import type { Insight, InsightWindow, InsightReport } from "./generated/memory.ts"
import { readInsightWindow, type InsightNodes } from "./insight-window.ts"
import {
  indexLiveNodes,
  serendipity,
  knowledgeGaps,
  decisionConflicts,
  type LiveNodes,
} from "./insight-pairs.ts"
import { relationshipInsights } from "./insight-relationships.ts"
import { insight, healthRows } from "./insights.ts"
import { compareUtf8 } from "./lexical.ts"

// @aura-source src/insights.rs:L543-L564
function velocityText(f32: number) {
  if (f32 >= 2 ** 23) return BigInt(f32).toString() + ".0"
  const scaled = f32 * 10
  const tenths = scaled % 2 === 0.5 ? Math.floor(scaled) : Math.round(scaled)
  return (tenths / 10).toFixed(1)
}

// @aura-source src/insights.rs:L414-L415
// @aura-source src/insights.rs:L520-L567
// @aura-issue UP-075 (docs/references/upstream-issues.md#up-075)
function trending(live: LiveNodes, results: Insight[]) {
  const rows = [...live.values()].filter((n) => n.activationVelocity >= 2 && n.days < 3)
  rows.sort((a, b) => b.activationVelocity - a.activationVelocity || compareUtf8(a.id, b.id))
  const first = rows[0]
  if (!first) return
  const top = velocityText(first.activationVelocity)
  results.push(
    insight(
      "CrossDomain",
      "trending",
      "Medium",
      rows.map((n) => n.id),
      rows.length + " records trending (velocity >= 2): top velocity " + top,
      { count: String(rows.length), top_velocity: top, threshold: "2.0" },
    ),
  )
}

// @aura-source src/insights.rs:L658-L698
function preferences(live: LiveNodes, results: Insight[]) {
  const groups = new Map<string, string[]>()
  for (const { id, tags, semanticType } of live.values()) {
    if (semanticType !== "preference") continue
    const domain = tags[0] ?? "general"
    const ids = groups.get(domain) ?? []
    ids.push(id)
    groups.set(domain, ids)
  }
  for (const [domain, ids] of [...groups].sort(([a], [b]) => compareUtf8(a, b))) {
    if (ids.length < 2) continue
    results.push(
      insight(
        "CrossDomain",
        "preference_pattern",
        "Medium",
        ids,
        "Preference pattern in '" +
          domain +
          "': " +
          ids.length +
          " preference records form a style cluster",
        { domain, preference_count: String(ids.length) },
      ),
    )
  }
}

// @aura-source src/insights.rs:L80-L89
function crossDomain(nodes: InsightNodes, insights: Insight[]): InsightReport {
  const live = indexLiveNodes(nodes)
  const surprises = serendipity(live, insights)
  trending(live, insights)
  const gaps = knowledgeGaps(live, insights)
  preferences(live, insights)
  const decisions = decisionConflicts(live, insights)
  return { insights, serendipity: surprises, knowledgeGaps: gaps, decisions }
}

export function detectCrossDomainInsights(input: InsightWindow): InsightReport {
  return crossDomain(readInsightWindow(input), [])
}

// @aura-source src/insights.rs:L51-L57
export function detectInsights(input: InsightWindow): InsightReport {
  const nodes = readInsightWindow(input)
  return crossDomain(nodes, [
    ...healthRows(nodes.map((n) => n.row)),
    ...relationshipInsights(nodes),
  ])
}
