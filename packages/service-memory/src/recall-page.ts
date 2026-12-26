import { captureRerankRead, type compileRerank } from "./cognitive-rerank.ts"
import type { Hit, MemoryRecord, RecallQuery } from "./generated/memory.ts"
import { applyRerank } from "./limited-rerank.ts"
import { structuredLimit } from "./provenance.ts"

export type RecallPath = "ordinary" | "structured" | "historical"

// @aura-source src/aura.rs:L3733-L3784
// @aura-source src/recall_service.rs:L179-L199
// @aura-source src/recall_service.rs:L302-L319
// @aura-source src/recall.rs:L2115-L2139
export function selectRecallPage(
  source: readonly MemoryRecord[],
  { namespace, query, at, limit }: RecallQuery,
  rerank: ReturnType<typeof compileRerank>,
  path: RecallPath = "ordinary",
) {
  const active = path !== "historical" && rerank?.namespace === namespace ? rerank : undefined
  const request = { namespace, query, at, limit }
  const records = active ? captureRerankRead(source, request, active) : source
  const widen = active !== undefined || path === "structured"
  function finish(hits: readonly Hit[]) {
    if (!active) return widen ? hits.slice(0, limit) : hits
    const ranked = applyRerank(hits, limit, active.signals).hits
    // @aura-issue UP-139 (docs/references/upstream-issues.md#up-139)
    const { excluded } = active
    const admitted = excluded?.size
      ? ranked.filter(({ record }) => !excluded.has(record.id))
      : ranked
    return admitted.slice(0, limit)
  }
  return {
    records,
    request: widen ? { ...request, limit: structuredLimit(limit) } : request,
    finish,
  }
}
