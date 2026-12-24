import { Layer } from "effect"
import {
  Bm25Memory,
  createMemory,
  InMemoryStorage,
  MiniSearchAlgorithm,
  MultiSignalMemory,
} from "@aura-memory/service-memory"
import corpus from "../../../fixtures/evaluation/lexical-quality.json" with { type: "json" }
import { scoreTop3 } from "./metrics.ts"

const namespace = "lab"
const at = 100
const limit = 3
const budget = 64
const miniSearch = Layer.merge(InMemoryStorage, MiniSearchAlgorithm)
type MemoryLayer = Parameters<typeof createMemory>[0]

// The client receives only the text. Labels and intent never enter the index or query.
export async function replay(
  layer: MemoryLayer,
  mode: "clean" | "reverse" | "noise" | "swapIds" = "clean",
) {
  // Post-hoc tie sensitivity only. The same permutation restores IDs before scoring.
  function mapId(id: string) {
    if (mode !== "swapIds") return id
    if (id === "m11") return "m25"
    return id === "m25" ? "m11" : id
  }
  const memory = createMemory(layer)
  try {
    const rows = mode === "reverse" ? corpus.documents.toReversed() : corpus.documents
    for (const { id, content } of rows) {
      await memory.remember({
        namespace,
        id: mapId(id),
        content,
        validFrom: at,
        validUntil: at + 100,
      })
    }
    if (mode === "noise") {
      const content = corpus.queries.map((q) => q.query).join(" ")
      await memory.remember({ namespace: "other", id: "foreign", content })
      await memory.remember({ namespace, id: "expired", content, validUntil: at })
      await memory.remember({ namespace, id: "future", content, validFrom: at + 1 })
    }

    const results = []
    for (const labels of corpus.queries) {
      const request = { namespace, query: labels.query, at, limit }
      const hits = await memory.recall(request)
      const capsule = await memory.contextCapsule(request, budget)
      if (
        hits.length > limit ||
        hits.some(
          ({ record, score }) =>
            record.namespace !== namespace ||
            record.validFrom !== at ||
            record.validUntil !== at + 100 ||
            !Number.isFinite(score),
        )
      ) {
        throw new Error("Invalid or out-of-scope hit on " + labels.id)
      }
      const ids = hits.map(({ record }) => mapId(record.id))
      const entries = capsule.entries.map((entry) => mapId(entry.id))
      if (
        capsule.namespace !== namespace ||
        capsule.tokenBudget !== budget ||
        capsule.estimatedTokens !== capsule.entries.reduce((n, e) => n + e.estimatedTokens, 0) ||
        capsule.estimatedTokens > budget ||
        (ids.length > 0 && !entries.length) ||
        entries.some((id, i) => id !== ids[i]) ||
        capsule.omittedCount !== hits.length - entries.length
      ) {
        throw new Error("Invalid capsule on " + labels.id)
      }
      results.push({
        id: labels.id,
        ids,
        scores: hits.map((hit) => hit.score),
        entries,
        ...scoreTop3(ids, labels),
      })
    }
    return results
  } finally {
    await memory.close()
  }
}

async function measure(layer: MemoryLayer) {
  const rows = await replay(layer)
  for (const mode of ["reverse", "noise"] as const) {
    const control = await replay(layer, mode)
    if (JSON.stringify(rows) !== JSON.stringify(control))
      throw new Error("Unstable results: " + mode)
  }
  const total = (key: "top1" | "recall" | "ndcg") => rows.reduce((n, row) => n + row[key], 0)
  return {
    direct: total("top1"),
    recall: total("recall") / rows.length,
    ndcg: total("ndcg") / rows.length,
    rows,
  }
}

async function compareAgainst(layer: MemoryLayer) {
  const bm25 = await measure(Bm25Memory)
  const other = await measure(layer)
  const changed: Record<"first" | "members" | "orderOnly" | "capsule", string[]> = {
    first: [],
    members: [],
    orderOnly: [],
    capsule: [],
  }
  for (const [i, a] of bm25.rows.entries()) {
    const b = other.rows[i]
    if (!b || a.id !== b.id) throw new Error("Unpaired query")
    if (a.ids[0] !== b.ids[0]) changed.first.push(a.id)
    if (a.ids.length !== b.ids.length || a.ids.some((id) => !b.ids.includes(id)))
      changed.members.push(a.id)
    else if (a.ids.some((id, index) => id !== b.ids[index])) changed.orderOnly.push(a.id)
    if (JSON.stringify(a.entries) !== JSON.stringify(b.entries)) changed.capsule.push(a.id)
  }
  return {
    documents: corpus.documents.length,
    queries: corpus.queries.length,
    bm25,
    other,
    changed,
  }
}

export async function compare() {
  const { other, ...report } = await compareAgainst(miniSearch)
  return { ...report, mini: other }
}

export async function compareMultiSignal() {
  const { other, ...report } = await compareAgainst(MultiSignalMemory)
  return { ...report, multi: other }
}
