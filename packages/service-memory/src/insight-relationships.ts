import { isAlive } from "./dynamics.ts"
import type { Insight, InsightWindow } from "./generated/memory.ts"
import { readInsightWindow, type InsightNodes } from "./insight-window.ts"
import { insight } from "./insights.ts"
import { compareUtf8 } from "./lexical.ts"
import { formatTrustScore } from "./trust-decimal.ts"

// @aura-source src/insights.rs:L149-L247
// @aura-issue UP-067 (docs/references/upstream-issues.md#up-067)
function tagInsights(nodes: InsightNodes) {
  type Group = { ids: string[]; working: boolean; identity: boolean }
  const groups = new Map<string, Group>()
  const explicit: string[] = []
  for (const {
    id,
    tags,
    row: { graph },
    semanticType,
  } of nodes) {
    for (const tag of tags) {
      const g: Group = groups.get(tag) ?? { ids: [], working: false, identity: false }
      g.ids.push(id)
      g.working ||= graph.level === 1
      g.identity ||= graph.level === 4
      groups.set(tag, g)
    }
    if (semanticType === "contradiction" && isAlive(graph.strength)) explicit.push(id)
  }
  const clusters: Insight[] = [],
    conflicts: Insight[] = []
  for (const [tag, { ids, working, identity }] of [...groups].sort(([a], [b]) =>
    compareUtf8(a, b),
  )) {
    if (ids.length >= 3)
      clusters.push(
        insight(
          "Relationships",
          "cluster",
          "Low",
          ids,
          "Cluster around tag '" + tag + "': " + ids.length + " records",
          { tag, cluster_size: String(ids.length) },
        ),
      )
    if (working && identity)
      conflicts.push(
        insight(
          "Relationships",
          "conflict",
          "High",
          [...ids],
          "Potential conflict on '" + tag + "': WORKING and IDENTITY records coexist",
          { tag, levels: "Working+Identity", signal: "level_mismatch" },
        ),
      )
  }
  if (explicit.length)
    conflicts.push(
      insight(
        "Relationships",
        "explicit_contradiction",
        "Critical",
        explicit,
        explicit.length + " records explicitly marked as contradictions — require resolution",
        { count: String(explicit.length), signal: "semantic_type" },
      ),
    )
  return [...clusters, ...conflicts]
}

// @aura-source src/insights.rs:L250-L298
function activity(nodes: InsightNodes) {
  const stale: string[] = [],
    hot: string[] = [],
    results: Insight[] = []
  for (const {
    id,
    days,
    row: { graph },
  } of nodes) {
    if (days >= 14 && isAlive(graph.strength)) stale.push(id)
    if (days < 1 && graph.activationCount >= 3) hot.push(id)
  }
  if (stale.length)
    results.push(
      insight(
        "Relationships",
        "stale_topics",
        "Low",
        stale,
        stale.length + " records not accessed in 14+ days",
        { count: String(stale.length), threshold_days: "14" },
      ),
    )
  if (hot.length)
    results.push(
      insight(
        "Relationships",
        "hot_topics",
        "Low",
        hot,
        hot.length + " hot records (frequently accessed recently)",
        { count: String(hot.length) },
      ),
    )
  return results
}

// @aura-source src/insights.rs:L301-L350
// @aura-source src/graph.rs:L98-L132
// @aura-issue UP-069 (docs/references/upstream-issues.md#up-069)
function connections(nodes: InsightNodes) {
  const pairs = new Map<string, Map<string, number>>()
  const hubs: string[] = []
  for (const { id, edges, types } of nodes) {
    if (edges.size >= 10) hubs.push(id)
    for (const [other, weight] of edges) {
      if (weight < 0.5 || types.get(other) !== "coactivation") continue
      // @aura-issue UP-070 (docs/references/upstream-issues.md#up-070)
      const [a, b] = compareUtf8(id, other) < 0 ? [id, other] : [other, id]
      const partners = pairs.get(a) ?? new Map<string, number>()
      partners.set(b, Math.max(partners.get(b) ?? 0, weight))
      pairs.set(a, partners)
    }
  }
  const results: Insight[] = []
  for (const [a, partners] of [...pairs].sort(([x], [y]) => compareUtf8(x, y))) {
    for (const [b, weight] of [...partners].sort(([x], [y]) => compareUtf8(x, y))) {
      const score = formatTrustScore(weight)
      results.push(
        insight(
          "Relationships",
          "coactivation_momentum",
          "Low",
          [a, b],
          "Strong co-activation between " + a + " and " + b + " (weight=" + score + ")",
          { connection_weight: score },
        ),
      )
    }
  }
  if (hubs.length)
    results.push(
      insight(
        "Relationships",
        "graph_hubs",
        "Medium",
        hubs,
        hubs.length + " hub records (10+ connections)",
        { count: String(hubs.length) },
      ),
    )
  return results
}

// @aura-source src/insights.rs:L353-L405
// @aura-issue UP-071 (docs/references/upstream-issues.md#up-071)
function chains(nodes: InsightNodes) {
  const firstChild = new Map<string, string>()
  for (const {
    id,
    row: {
      graph: { causedById },
    },
  } of nodes) {
    if (causedById !== undefined && !firstChild.has(causedById)) firstChild.set(causedById, id)
  }
  const results: Insight[] = []
  for (const {
    id,
    row: { graph },
  } of nodes) {
    if (graph.causedById !== undefined || !firstChild.has(id)) continue
    const path = [id]
    let parent = id
    for (let i = 0; i < 10; i++) {
      const child = firstChild.get(parent)
      if (!child) break
      path.push(child)
      parent = child
    }
    results.push(
      insight(
        "Relationships",
        "causal_chain",
        "Low",
        path,
        "Causal chain of " + path.length + " records",
        { chain_length: String(path.length) },
      ),
    )
  }
  return results
}

// @aura-source src/insights.rs:L68-L78
export function detectRelationshipInsights(input: InsightWindow): readonly Insight[] {
  return relationshipInsights(readInsightWindow(input))
}
export function relationshipInsights(nodes: InsightNodes): readonly Insight[] {
  return [...tagInsights(nodes), ...activity(nodes), ...connections(nodes), ...chains(nodes)]
}
