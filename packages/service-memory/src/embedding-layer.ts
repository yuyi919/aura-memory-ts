// @aura-source src/embedding.rs:L15-L27
import { Cause, Context, Effect, Exit, Layer, Option } from "effect"
import { compileRerank } from "./cognitive-rerank.ts"
import { selectRecallPage, type RecallPath } from "./recall-page.ts"
import { EmbeddingIndex } from "./embedding.ts"
import { prepareRecall, type MultiSignalOptions } from "./expansion.ts"
import type { FusionMode } from "./fusion.ts"
import {
  AuraAlgorithm,
  AuraLLM,
  type EmbedKind,
  type RecallQuery,
  type MemoryRecord,
} from "./generated/memory.ts"
import { rankingService, snapshotRecord, tryRank, rankAtClock } from "./layers.ts"
import { isVisible } from "./lexical.ts"
import { createMultiSignalSearch } from "./multisignal.ts"
import { Storage } from "./storage.ts"

export const DefaultNoopLlmLayer = /* @__PURE__ */ Layer.succeed(AuraLLM, {
  embed: () => Effect.succeed(Option.none()),
})

// @aura-source src/aura.rs:L6207-L6244
// Only the optional provider may degrade to no signal. Never suppress an interruption
// or include private input or provider error details in diagnostics.
function embed(provider: typeof AuraLLM.Service, text: string, kind: EmbedKind) {
  return Effect.suspend(() => provider.embed(text, kind)).pipe(
    Effect.map((value): readonly number[] | undefined => {
      const result = Option.getOrUndefined(value)
      if (!Array.isArray(result)) return
      // Copy only own entries. Array.slice would turn inherited values into real coordinates.
      const copy: number[] = []
      const length = result.length
      for (let i = 0; i < length; i++) {
        if (!Object.hasOwn(result, i)) return
        const entry: unknown = result[i]
        if (typeof entry !== "number") return
        copy.push(entry)
      }
      return copy
    }),
    Effect.catchCause((cause) =>
      Cause.hasInterrupts(cause)
        ? Effect.interrupt
        : Effect.as(Effect.logWarning("Optional memory embedding unavailable"), undefined),
    ),
  )
}

// @aura-source src/aura.rs:L1992-L2001
// @aura-source src/aura.rs:L6278-L6289
// @aura-source src/recall.rs:L1684-L1705
export function attachEmbeddings(
  base: typeof Storage.Service,
  llm: typeof AuraLLM.Service,
  mode: FusionMode,
  plan: ReturnType<typeof prepareRecall>,
  rerank: ReturnType<typeof compileRerank>,
  historical = false,
) {
  const index = new EmbeddingIndex()
  const search = createMultiSignalSearch(plan, historical)
  // A pushed page owns its ranking. Do not send either documents or queries to a provider.
  const storage = base.search
    ? base
    : Storage.of({
        read: (namespace) => base.read(namespace),
        save: (record) =>
          Effect.flatMap(base.save(record), (row) => {
            const saved = snapshotRecord(row)
            return Effect.acquireUseRelease(
              Effect.sync(() => index.reserve(saved)),
              () => embed(llm, saved.content, "document"),
              (publish, exit) =>
                Effect.sync(() => publish(Exit.isSuccess(exit) ? exit.value : undefined)),
            ).pipe(Effect.as(saved))
          }),
      })
  function rank(
    source: readonly MemoryRecord[],
    query: RecallQuery,
    path: RecallPath = "ordinary",
    known?: (record: MemoryRecord) => boolean,
  ) {
    return Effect.gen(function* () {
      const { records, request, finish } = yield* tryRank(() =>
        selectRecallPage(source, query, rerank, path),
      )
      const active = yield* tryRank(() =>
        index.hasVisible(records.filter((r) => isVisible(r, request) && (!known || known(r)))),
      )
      const vector = active ? yield* embed(llm, request.query, "query") : undefined
      return yield* rankAtClock(plan, (now) =>
        finish(
          search(
            records,
            request,
            mode,
            (visible) => (vector ? index.search(visible, vector, request.limit) : []),
            now,
            known,
          ).ranked,
        ),
      )
    })
  }
  return { storage, rank, algorithm: rankingService((rows, request) => rank(rows, request)) }
}

/** Supply Storage and LLM once. No embeddings are read from disk or backfilled. */
export function withEmbeddings(mode: FusionMode = "equal", options?: MultiSignalOptions) {
  const plan = prepareRecall(options)
  const rerank = compileRerank(options)
  return Layer.effectContext(
    Effect.gen(function* () {
      const base = yield* Storage
      const llm = yield* AuraLLM
      const { storage, algorithm } = attachEmbeddings(base, llm, mode, plan, rerank)
      return Context.make(Storage, storage).pipe(Context.add(AuraAlgorithm, algorithm))
    }),
  )
}
