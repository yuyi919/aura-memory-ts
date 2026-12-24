// @aura-source src/ngram.rs:L211-L236
// Scope is a local precondition. No consolidation pass or mixed-snapshot filtering.
import type { MemoryRecord, SimilarMemoryPair, SynonymPair } from "./generated/memory.ts"
import { decodePairRecords, decodeSynonymPairs, hasText } from "./model.ts"
import { NgramIndex } from "./ngram.ts"

/**
 * Inspect an authorized single-namespace snapshot in O(n²) pair comparisons.
 * The caller chooses the visible records. Matching signatures do not prove equivalence.
 */
export function findSimilarMemoryPairs(
  namespace: string,
  records: readonly MemoryRecord[],
  threshold: number,
  synonyms: readonly SynonymPair[] = [],
): readonly SimilarMemoryPair[] {
  if (typeof namespace !== "string" || !hasText(namespace))
    throw new RangeError("invalid namespace")
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
    throw new RangeError("expected a threshold in [0, 1]")
  }
  const snapshot = decodePairRecords(records)
  // Even records without any shingles must satisfy the identity and scope invariants.
  const ids = new Set<string>()
  for (const { namespace: scope, id } of snapshot) {
    if (namespace !== scope) throw new RangeError("mixed namespaces")
    if (ids.has(id)) throw new RangeError("duplicate record")
    ids.add(id)
  }
  const index = new NgramIndex(decodeSynonymPairs(synonyms))
  for (const { id, content } of snapshot) index.add(id, content)
  return index.findSimilarPairs(threshold)
}
