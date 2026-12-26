// @aura-source src/recall.rs:L653-L813
import type { Hit, MemoryRecord } from "./generated/memory.ts"
import { compareUtf8 } from "./lexical.ts"
import { tieKey } from "./tie-key.ts"

export type EvidenceOrigin = {
  readonly sourceType?: string
  readonly channel?: string
  readonly claimCertainty?: string
  readonly relayedByModel?: boolean
}

// @aura-source src/ingress.rs:L88-L96
export function sourceTypeRank(label: string): number {
  switch (label) {
    case "recorded":
      return 3
    case "inferred":
      return 1
    case "generated":
      return 0
    default:
      return 2 // retrieved and unknown labels
  }
}

// @aura-source src/certainty.rs:L288-L307
export function effectiveSourceType({
  sourceType = "recorded",
  claimCertainty,
  relayedByModel,
}: EvidenceOrigin): string {
  const label =
    relayedByModel && sourceTypeRank(sourceType) > sourceTypeRank("retrieved")
      ? "retrieved"
      : sourceType
  const weak = claimCertainty === "hearsay" || claimCertainty === "speculative"
  return weak && sourceTypeRank(label) > sourceTypeRank("inferred") ? "inferred" : label
}

// @aura-source src/recall.rs:L653-L687
const cap = 2
const poolFactor = 3
const repeatDecay = 0.5

function surplus(counts: Map<string, number>, group: string) {
  const count = (counts.get(group) ?? 0) + 1
  counts.set(group, count)
  return Math.max(0, count - cap)
}

export function sourceGuard(origin: (record: MemoryRecord) => EvidenceOrigin) {
  // Keep the original source label and the literal Rust delimiters in the group key.
  function classify(hit: Hit) {
    const { record } = hit
    const evidence = origin(record)
    const tags = (record.tags ?? []).toSorted(compareUtf8).join(",")
    const topic = `${record.namespace}|${tags}`
    const group =
      effectiveSourceType(evidence) === "recorded"
        ? undefined
        : `${topic}|${evidence.sourceType ?? "recorded"}|${evidence.channel ?? ""}`
    return { hit, topic, group }
  }

  // @aura-source src/recall.rs:L689-L769
  function collect(limit: number, run: (limit: number) => readonly Hit[]): readonly Hit[] {
    const list = run(limit)
    const counts = new Map<string, number>()
    const crowded = list.some((hit) => {
      const { group } = classify(hit)
      return group !== undefined && surplus(counts, group) > 0
    })
    if (!crowded) return list

    const pool = run(limit * poolFactor)
    if (pool.length <= limit) return pool
    const kept = pool.slice(0, limit).map(classify)
    for (const hit of pool.slice(limit)) {
      const candidate = classify(hit)
      if (candidate.group !== undefined) continue
      counts.clear()
      let last = -1
      for (const [position, { topic, group }] of kept.entries()) {
        if (topic === candidate.topic && group !== undefined && surplus(counts, group) > 0)
          last = position
      }
      if (last !== -1) {
        kept.splice(last, 1)
        kept.push(candidate)
      }
    }
    return kept.map(({ hit }) => hit)
  }

  // @aura-source src/recall.rs:L771-L813
  function discount(scored: readonly Hit[]): readonly Hit[] {
    const entries = scored.map(classify)
    const firstHand = new Set(
      entries.filter((entry) => entry.group === undefined).map((entry) => entry.topic),
    )
    const competing = entries.flatMap(({ hit, topic, group }, index) =>
      group !== undefined && firstHand.has(topic)
        ? [{ hit, group, index, key: tieKey(hit.record.content) }]
        : [],
    )
    // Stable when both score and content key match, regardless of record ID.
    competing.sort(
      (a, b) => b.hit.score - a.hit.score || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
    )
    const result = scored.slice()
    const counts = new Map<string, number>()
    for (const { hit, group, index } of competing) {
      const exponent = surplus(counts, group)
      if (exponent > 0) {
        const factor = Math.fround(repeatDecay ** exponent)
        result[index] = { record: hit.record, score: Math.fround(hit.score * factor) }
      }
    }
    return result
  }
  return { collect, discount }
}
