import { jaccard } from "./concept-terms.ts"
import { importance, isAlive } from "./dynamics.ts"
import type { Insight } from "./generated/memory.ts"
import { insight } from "./insights.ts"
import type { InsightNodes } from "./insight-window.ts"
import { compareUtf8 } from "./lexical.ts"
import { truncateScalars } from "./semantic-words.ts"
import { formatTrustScore } from "./trust-decimal.ts"

const f32 = Math.fround
const maxChecks = 5000
type Node = InsightNodes[number] & {
  score: number
  terms: ReadonlySet<string>
  neighbours: Map<string, number>
}
export type LiveNodes = ReadonlyMap<string, Node>

// @aura-source src/record.rs:L265-L280
// @aura-source src/insights.rs:L426-L455
export function indexLiveNodes(nodes: InsightNodes): LiveNodes {
  const live = new Map<string, Node>()
  for (const node of nodes) {
    const { graph } = node.row
    if (!isAlive(graph.strength)) continue
    const score = importance({
      ...graph,
      connectionCount: node.edges.size,
      salience: node.salience,
    })
    live.set(node.id, { ...node, score, terms: new Set(node.tags), neighbours: new Map() })
  }
  // @aura-issue UP-074 (docs/references/upstream-issues.md#up-074)
  for (const a of live.values())
    for (const [id, w] of a.edges) {
      const b = live.get(id)
      if (!b) continue
      const weight = Math.max(w, a.neighbours.get(id) ?? 0)
      a.neighbours.set(id, weight)
      b.neighbours.set(a.id, weight)
    }
  return live
}

// @aura-source src/insights.rs:L763-L776
function similarity(a: Node, b: Node) {
  if (!a.terms.size && !b.terms.size) return 1
  return a.terms.size < b.terms.size ? jaccard(a.terms, b.terms) : jaccard(b.terms, a.terms)
}

// @aura-source src/insights.rs:L408-L412
// @aura-source src/insights.rs:L417-L425
// @aura-issue UP-073 (docs/references/upstream-issues.md#up-073)
function relation(a: Node, b: Node) {
  const weight = a.edges.get(b.id)
  const kind = a.types.get(b.id)
  if (weight === undefined || weight < f32(0.6)) return
  if (kind === "associative" || kind === "reflective" || kind === "coactivation")
    return { a, b, kind, weight }
}

// @aura-source src/insights.rs:L426-L518
// @aura-issue UP-072 (docs/references/upstream-issues.md#up-072)
export function serendipity(nodes: LiveNodes, results: Insight[]) {
  let checked = 0
  for (const left of nodes.values()) {
    if (left.score < f32(0.3)) continue
    for (const id of [...left.neighbours.keys()].sort(compareUtf8)) {
      if (compareUtf8(id, left.id) <= 0) continue
      const right = nodes.get(id)
      if (!right || right.score < f32(0.3)) continue
      if (
        left.types.get(id) === "causal" ||
        right.types.get(left.id) === "causal" ||
        left.parent === id ||
        right.parent === left.id
      )
        continue
      const forward = relation(left, right),
        reverse = relation(right, left)
      const choice = !forward || (reverse && reverse.weight > forward.weight) ? reverse : forward
      if (!choice) continue
      if (checked === maxChecks) return { checked, complete: false }
      checked++
      const { a, b, kind, weight } = choice
      const overlap = similarity(a, b)
      if (overlap >= f32(0.2)) continue
      const label = (node: Node) =>
        "'" +
        truncateScalars(node.row.graph.record.content, 40) +
        "' (" +
        (node.tags[0] ?? "untagged") +
        ")"
      const w = formatTrustScore(weight),
        ratio = formatTrustScore(overlap)
      results.push(
        insight(
          "CrossDomain",
          "serendipity",
          "Medium",
          [a.id, b.id],
          "Cross-domain connection: " +
            label(a) +
            " <-> " +
            label(b) +
            " weight=" +
            w +
            ", jaccard=" +
            ratio,
          {
            connection_weight: w,
            tag_jaccard: ratio,
            connection_type: kind,
            importance_a: formatTrustScore(a.score),
            importance_b: formatTrustScore(b.score),
          },
        ),
      )
    }
  }
  return { checked, complete: true }
}

type BridgeMember = Pick<Node, "tags" | "neighbours">
type BridgeIndex = ReadonlyMap<string, BridgeMember>

// @aura-source src/insights.rs:L596-L638
function singleBridge(a: Set<BridgeMember>, b: Set<BridgeMember>, live: BridgeIndex) {
  const [small, large] = a.size <= b.size ? [a, b] : [b, a]
  for (const member of small) if (large.has(member)) return null
  let first: number | undefined
  for (const member of small) {
    for (const [id, weight] of member.neighbours) {
      const other = live.get(id)
      if (!other || !large.has(other)) continue
      if (first !== undefined) return null
      first = weight
    }
  }
  return { count: first === undefined ? "0" : "1", weight: formatTrustScore(first ?? 0) }
}

// @aura-source src/insights.rs:L573-L656
// @aura-issue UP-074 (docs/references/upstream-issues.md#up-074)
export function knowledgeGaps(live: BridgeIndex, results: Insight[]) {
  const groups = new Map<string, Set<BridgeMember>>()
  for (const node of live.values())
    for (const tag of node.tags) {
      const group = groups.get(tag) ?? new Set<BridgeMember>()
      group.add(node)
      groups.set(tag, group)
    }
  const clusters = [...groups].filter(([, g]) => g.size >= 3).sort(([a], [b]) => compareUtf8(a, b))
  let checked = 0
  for (const [i, [left, a]] of clusters.entries()) {
    for (let j = i + 1; j < clusters.length; j++) {
      if (checked === maxChecks) return { checked, complete: false }
      checked++
      const entry = clusters[j]
      if (!entry) throw new Error("Missing insight cluster")
      const [right, b] = entry
      const link = singleBridge(a, b, live)
      // @aura-issue UP-076 (docs/references/upstream-issues.md#up-076)
      if (!link) continue
      results.push(
        insight(
          "CrossDomain",
          "knowledge_gap",
          "Low",
          [],
          "Knowledge gap between '" +
            left +
            "' (" +
            a.size +
            " records) and '" +
            right +
            "' (" +
            b.size +
            " records): " +
            link.count +
            " bridge connections",
          {
            cluster_a_tag: left,
            cluster_b_tag: right,
            cluster_a_size: String(a.size),
            cluster_b_size: String(b.size),
            bridge_count: link.count,
            avg_bridge_weight: link.weight,
          },
        ),
      )
    }
  }
  return { checked, complete: true }
}

// @aura-source src/insights.rs:L700-L759
// @aura-issue UP-067 (docs/references/upstream-issues.md#up-067)
export function decisionConflicts(live: LiveNodes, results: Insight[]) {
  const postings = new Map<string | null, Node[]>()
  const hits: Insight[] = []
  let checked = 0,
    complete = true
  scan: for (const b of live.values()) {
    if (b.semanticType !== "decision") continue
    const seen = new Set<Node>()
    for (const tag of b.tags.length ? b.tags : [null]) {
      const peers = postings.get(tag) ?? []
      for (const a of peers) {
        if (seen.has(a)) continue
        if (checked === maxChecks) {
          complete = false
          break scan
        }
        seen.add(a)
        checked++
        const score = similarity(a, b)
        if (score < f32(0.3)) continue
        const shared = a.tags.filter((t) => b.terms.has(t)).join(", ")
        const quote = (node: Node) => "'" + truncateScalars(node.row.graph.record.content, 50) + "'"
        hits.push(
          insight(
            "CrossDomain",
            "decision_conflict",
            "High",
            [a.id, b.id],
            "Potentially conflicting decisions on [" +
              shared +
              "]: " +
              quote(a) +
              " vs " +
              quote(b),
            {
              tag_overlap: formatTrustScore(score),
              strength_a: formatTrustScore(a.row.graph.strength),
              strength_b: formatTrustScore(b.row.graph.strength),
              shared_tags: shared,
            },
          ),
        )
      }
      peers.push(b)
      postings.set(tag, peers)
    }
  }
  hits.sort(
    (a, b) =>
      compareUtf8(a.recordIds[0] ?? "", b.recordIds[0] ?? "") ||
      compareUtf8(a.recordIds[1] ?? "", b.recordIds[1] ?? ""),
  )
  results.push(...hits)
  return { checked, complete }
}
