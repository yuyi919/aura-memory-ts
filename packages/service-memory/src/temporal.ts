// @aura-source src/aura.rs:L3049-L3163
// @aura-source src/recall_service.rs:L124-L150
import { Clock, Context, Effect, Layer, Option, Scheduler } from "effect"
import { activateAndStrengthen, type Activation } from "./activation.ts"
import { TagAssociations, type GraphEdges } from "./association.ts"
import { attachEmbeddings } from "./embedding-layer.ts"
import {
  configureRecall,
  makePlan,
  type MultiSignalOptions,
  type RecallProvenance,
} from "./expansion.ts"
import { feedbackPatch, feedbackSnapshot } from "./feedback.ts"
import type { FusionMode } from "./fusion.ts"
import {
  AuraAlgorithm,
  AuraFeedback,
  AuraLLM,
  AuraTimeline,
  AuraProvenance,
  StorageError,
  type MemoryRecord,
  type MemoryActivity,
  type WriteStamp,
} from "./generated/memory.ts"
import { makeWriteStamper, validateWriteEvidence, type WriteSettings } from "./stamp.ts"
import { rankByProvenance, structuredLimit } from "./provenance.ts"
import { InMemoryStorage, tryRank } from "./layers.ts"
import { SessionTracker } from "./session.ts"
import { unixSeconds } from "./time.ts"
import { trustDefaults } from "./trust.ts"
import { Storage } from "./storage.ts"

type Timed = Activation &
  GraphEdges & {
    readonly feedbackLast?: string
    readonly stamp?: WriteStamp
    readonly createdAt: number
    readonly provenance: RecallProvenance
  }

// @aura-source src/record.rs:L214-L252
// Last supported year of the four-digit RFC 3339 timestamp used in trust scoring.
const startOfYear10000 = 253_402_300_800_000
// A custom clock effect can explicitly yield after sampling. Use the injected
// clock's synchronous accessor for commits, just like Effect's default clock.
const commitMillis = /* @__PURE__ */ Clock.clockWith((clock) =>
  Effect.sync(() => clock.currentTimeMillisUnsafe()),
)
const systemMillis = /* @__PURE__ */ Effect.flatMap(commitMillis, (ms) =>
  Number.isFinite(ms) && ms < startOfYear10000
    ? Effect.succeed(Math.max(0, ms))
    : Effect.fail(new StorageError({ reason: "invalid system clock" })),
)

const systemTime = /* @__PURE__ */ Effect.map(systemMillis, unixSeconds)

function snapshot(row: Timed): MemoryActivity {
  const { createdAt, lastActivated, strength, activationCount, activationVelocity } = row
  return { createdAt, lastActivated, strength, activationCount, activationVelocity }
}

// Prevent a budget yield between synchronous map updates and their result. An
// uninterruptible effect alone still lets readers observe partial commits.
// Only wrap the private in-memory operations, never ranking or model calls.
const commit = Effect.provideService(Scheduler.PreventSchedulerYield, true)

export type TemporalMemoryOptions = MultiSignalOptions & {
  /** Opt in to channel-derived provenance at write time. */
  readonly write?: WriteSettings
  /** Connect records by exact tags. Popularity is measured across this entire instance. */
  readonly associateByTags?: boolean
}

/** Independent in-memory history. Supply the optional model explicitly, or use DefaultNoopLlmLayer. */
export function makeTemporalMemory(
  options: TemporalMemoryOptions = {},
  mode: FusionMode = trustDefaults.fusionMode,
) {
  const {
    minStrength = 0.1,
    expandConnections = true,
    trust = {},
    nodes = [],
    write,
    associateByTags = false,
  } = options
  if (typeof associateByTags !== "boolean") throw new RangeError("invalid tag association setting")
  const stamp = write === undefined ? undefined : makeWriteStamper(write)
  const config = configureRecall(
    { minStrength, expandConnections, trust, nodes },
    stamp && validateWriteEvidence,
  )
  return Layer.effectContext(
    Effect.gen(function* () {
      const base = yield* Storage
      const read = base.read
      if (!read) throw new Error("Temporal memory requires scoped reads")
      const llm = yield* AuraLLM
      const states = new Map<string, Map<string, Timed>>()
      const sessions = new SessionTracker(states)
      const associations = associateByTags ? new TagAssociations() : undefined
      const lookup = ({ namespace, id }: MemoryRecord) => states.get(namespace)?.get(id)
      const plan = makePlan({
        ...config,
        metadata(record) {
          const initial = config.metadata(record)
          const row = lookup(record)
          if (!row) return initial
          const { strength, connections, provenance } = row
          return { ...initial, strength, connections, provenance }
        },
      })
      // Commit creation time with the private synchronous store, before any optional provider.
      const timed = Storage.of({
        read,
        save: (record) =>
          Effect.flatMap(systemMillis, (millis) =>
            Effect.map(base.save(record), (saved) => {
              const createdAt = unixSeconds(millis)
              const { namespace, id } = saved
              const initial = config.metadata(saved)
              const bucket = states.get(namespace) ?? new Map<string, Timed>()
              // @aura-source src/aura.rs:L1870-L1885
              const origin = stamp?.(saved.tags ?? [], initial.provenance, Math.trunc(millis))
              // @aura-source src/aura.rs:L1934-L1974
              const links: GraphEdges = {
                connections: initial.connections,
                connectionTypes: new Map(),
              }
              bucket.set(id, {
                createdAt,
                lastActivated: createdAt,
                activationCount: 0,
                activationVelocity: 0,
                strength: initial.strength,
                ...(associations?.insert(saved, links, bucket) ?? links),
                ...(origin ?? {
                  provenance: {
                    source: "agent",
                    createdAt: new Date(millis).toISOString(),
                    ...initial.provenance,
                  },
                }),
              })
              states.set(namespace, bucket)
              return saved
            }),
          ).pipe(Effect.uninterruptible, commit),
      })
      const { storage, algorithm, rank } = attachEmbeddings(timed, llm, mode, plan, true)
      // @aura-source src/aura.rs:L11081-L11153
      const feedback = AuraFeedback.of({
        submit: (namespace, id, useful) =>
          Effect.suspend(() => {
            const bucket = states.get(namespace)
            if (!bucket?.has(id)) return Effect.succeed(false)
            return Effect.map(systemTime, (now) => {
              // Re-read after the clock callback and publish the update in one turn.
              const row = bucket.get(id)
              if (!row) return false
              bucket.set(id, { ...row, ...feedbackPatch(row, useful, now) })
              return true
            })
          }).pipe(commit),
        stats: (namespace, id) =>
          Effect.sync(() =>
            Option.map(Option.fromNullishOr(states.get(namespace)?.get(id)), feedbackSnapshot),
          ),
      })
      // @aura-source src/aura.rs:L3002-L3047
      const provenance = AuraProvenance.of({
        adjust: (hits) =>
          tryRank(() => rankByProvenance(hits, (record) => lookup(record)?.provenance)),
      })
      // @aura-source src/aura.rs:L3343-L3364
      // @aura-source src/recall_service.rs:L302-L319
      const timeline = AuraTimeline.of({
        // @aura-source src/aura.rs:L3471-L3535
        // @aura-source src/aura.rs:L3725-L3789
        // This is the bounded candidate window with the cognitive engines off.
        searchStructured: ({ namespace, query, limit }) =>
          Effect.gen(function* () {
            const rows = yield* read(namespace)
            const at = yield* systemTime
            const candidates = yield* rank(rows, {
              namespace,
              query,
              at,
              limit: structuredLimit(limit),
            })
            return candidates.slice(0, limit)
          }),
        searchAsOf: (request) =>
          Effect.flatMap(read(request.namespace), (rows) => rank(rows, request)),
        searchAt: (request) =>
          Effect.flatMap(read(request.namespace), (rows) =>
            rank(rows, request, (record) => (lookup(record)?.createdAt ?? Infinity) <= request.at),
          ),
        writeStamp: (namespace, id) =>
          Effect.sync(() =>
            Option.map(Option.fromNullishOr(states.get(namespace)?.get(id)?.stamp), (row) => ({
              ...row,
            })),
          ),
        activity: (namespace, id) =>
          Effect.sync(() =>
            Option.map(Option.fromNullishOr(states.get(namespace)?.get(id)), snapshot),
          ),
        // @aura-source src/aura.rs:L5702-L5707
        endSession: (id) => Effect.sync(() => Option.fromNullishOr(sessions.end(id))).pipe(commit),
        // @aura-source src/graph.rs:L144-L158
        cleanupStaleSessions: () =>
          Effect.map(systemTime, (now) => sessions.cleanup(now)).pipe(commit),
        // @aura-source src/recall_service.rs:L201-L213
        // @aura-source src/recall.rs:L857-L899
        // Compute against current state after ranking, then publish the whole patch without yielding.
        activate: (hits, session) => {
          const first = hits[0]
          if (!first && Option.isNone(session)) return Effect.succeed(hits)
          // Hand off after the potentially expensive read. Cancellation is accepted
          // here, before taking the commit timestamp or changing any live row.
          const publish = Effect.flatMap(systemTime, (now) =>
            Effect.try({
              try: () => {
                if (!first) {
                  if (Option.isSome(session)) sessions.track(session.value, now)
                  return hits
                }
                const { namespace } = first.record
                const bucket = states.get(namespace)
                if (!bucket) throw new Error("missing activation namespace")
                const patch = activateAndStrengthen(
                  bucket,
                  hits.map((hit) => hit.record.id),
                  now,
                )
                for (const [id, change] of patch) {
                  const row = bucket.get(id)
                  if (!row) throw new Error("missing activation")
                  bucket.set(id, { ...row, ...change })
                }
                if (Option.isSome(session)) {
                  sessions.track(session.value, now, {
                    namespace,
                    ids: patch.keys(),
                  })
                }
                return hits
              },
              catch: () => new StorageError({ reason: "activation failed" }),
            }),
          )
          return Effect.andThen(Effect.yieldNow, publish.pipe(commit))
        },
      })
      return Context.make(Storage, storage).pipe(
        Context.add(AuraAlgorithm, algorithm),
        Context.add(AuraFeedback, feedback),
        Context.add(AuraTimeline, timeline),
        Context.add(AuraProvenance, provenance),
      )
    }),
  ).pipe(Layer.provide(Layer.fresh(InMemoryStorage)))
}
