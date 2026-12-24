import { Context, Effect } from "effect"
import {
  AuraAlgorithm,
  AuraLexical,
  type AuraWriter,
  type Hit,
  type MemoryRecord,
  type RecallQuery,
  StorageError,
} from "./generated/memory.ts"
import { isVisible } from "./lexical.ts"
import { decodeSearchHits } from "./model.ts"

// @aura-source src/lexical.rs:L109-L232
type Read = (namespace: string) => Effect.Effect<readonly MemoryRecord[], StorageError>
type Search = (query: RecallQuery) => Effect.Effect<readonly Hit[], StorageError>
type Backend = typeof AuraWriter.Service &
  (
    | { readonly read: Read; readonly search?: never }
    | { readonly search: Search; readonly read?: Read }
  )

/** A backend must supply either scoped reads or a complete top-K search. */
export class Storage extends Context.Service<Storage, Backend>()("AuraStorage") {}

// @aura-source src/record.rs:L286-L303
// @aura-source src/lexical.rs:L218-L232
// Never filter or reorder a partial page. A bad page could already have displaced a valid hit.
function checkedPage(query: RecallQuery, page: unknown) {
  return Effect.try({
    try: () => {
      if (!Array.isArray(page) || page.length > query.limit) throw new RangeError("invalid page")
      const hits = decodeSearchHits(page)
      // A host adapter may expose live rows. Check the decoded snapshot, too.
      if (hits.length > query.limit) throw new RangeError("limit exceeded")
      const ids = new Set<string>()
      let previous = Infinity
      for (const { record, score } of hits) {
        if (!isVisible(record, query) || ids.has(record.id) || score > previous) {
          throw new Error("invalid lexical hit")
        }
        ids.add(record.id)
        previous = score
      }
      return hits
    },
    catch: () => new StorageError({ reason: "invalid lexical search results" }),
  })
}

// Decide by capability, never by result count or error. Both paths share the caller's storage.
export const lexical = Effect.gen(function* () {
  const storage = yield* Storage
  if (storage.search) {
    const search = storage.search.bind(storage)
    return AuraLexical.of({
      // Keep the decoded request as the validation authority even for mutable JS adapters.
      search: (query) => Effect.flatMap(search({ ...query }), (page) => checkedPage(query, page)),
    })
  }
  const algorithm = yield* AuraAlgorithm
  return AuraLexical.of({
    search: (query) =>
      Effect.flatMap(storage.read(query.namespace), (records) => algorithm.rank(records, query)),
  })
})
