import { Effect, Layer, Schema } from "effect"
import type { BeliefRound } from "./belief-round.ts"
import { captureCorrections, visibleEvidence } from "./discovery-input.ts"
import { DiscoveryRound, freezeProjection } from "./discovery-round.ts"
import {
  AlgorithmError,
  AuraMaintenance,
  MaintenanceRequest,
  maintenancePass,
  type MaintenanceCycle,
  type MaintenanceInitial,
  type MaintenanceReport,
  type WinnerVerdict,
} from "./generated/memory.ts"
import { detectInsights } from "./insight-cross.ts"
import { dataFields, dataList, ownField } from "./list-input.ts"
import {
  maintenanceTime,
  readMaintenanceWindow,
  recordId,
  withDecayRow,
} from "./maintenance-input.ts"
import {
  currentLifecycle,
  cycleValue,
  identityLabels,
  pruneRemovedEdges,
} from "./maintenance-lifecycle.ts"
import { summarizeCycle } from "./maintenance-report.ts"
import { InputError } from "./model.ts"
import { previewPostDiscovery } from "./post-discovery.ts"
import { timestampParts } from "./trust.ts"

type Decide = (round: BeliefRound) => readonly WinnerVerdict[]
type Progress = { round: DiscoveryRound; history: readonly MaintenanceCycle[] }
const token = Symbol("maintenance")
const decode = Schema.decodeUnknownSync(
  Schema.Struct({ ...MaintenanceRequest.fields, window: Schema.Unknown }),
  { onExcessProperty: "error" },
)

// @aura-source src/aura.rs:L6429-L6476
function readRequest(input: unknown, previous: MaintenanceRun | undefined) {
  const fields = dataFields(input)
  captureCorrections(fields)
  if (Object.hasOwn(fields, "nonIdentityTags"))
    fields.nonIdentityTags = dataList(fields.nonIdentityTags)
  const req = decode(fields)
  const window = readMaintenanceWindow(req.window)
  const cycle = cycleValue(req.cycle)
  if (previous !== undefined) {
    const before = timestampParts(previous.report.current.metrics.timestamp)
    const now = timestampParts(window.at)
    if (
      !now ||
      !before ||
      previous.namespace !== window.namespace ||
      cycle <= cycleValue(previous.cycle) ||
      before.seconds > now.seconds ||
      (before.seconds === now.seconds && before.nanos > now.nanos)
    )
      throw new RangeError("Out-of-order or unrelated maintenance history")
  }
  return { ...req, window }
}

// @aura-source src/maintenance_service.rs:L36-L59
// @aura-source src/maintenance_service.rs:L78-L202
// @aura-issue UP-113 (docs/references/upstream-issues.md#up-113)
function initialize(request: MaintenanceRequest): MaintenanceInitial {
  const { window, cycle } = request
  const { namespace, records, contradictions } = window
  const at = maintenanceTime(window.at)
  const active = records.filter((item) => visibleEvidence(item.evidence, at))
  const identityTags = ownField(window, "identityTags")
  const nonIdentityTags = ownField(request, "nonIdentityTags")
  const levelFixInterval = ownField(request, "levelFixInterval")
  const decayEnabled = ownField(request, "decayEnabled")
  const reflectEnabled = ownField(request, "reflectEnabled")
  const lifecycle = currentLifecycle(
    {
      namespace,
      cycle,
      records: active.map((item) => item.evidence.record),
      ...(identityTags === undefined ? {} : { identityTags }),
      ...(nonIdentityTags === undefined ? {} : { nonIdentityTags }),
      ...(levelFixInterval === undefined ? {} : { levelFixInterval }),
      ...(decayEnabled === undefined ? {} : { decayEnabled }),
      ...(reflectEnabled === undefined ? {} : { reflectEnabled }),
    },
    contradictions,
  )
  const removed = new Set(lifecycle.removedIds)
  const updated = new Map(lifecycle.records.map((item) => [item.row.graph.record.id, item]))
  const current = {
    ...window,
    contradictions: contradictions.filter(
      ({ left, right }) => !removed.has(left) && !removed.has(right),
    ),
    records: records
      .filter((item) => !removed.has(recordId(item)))
      .map((item) => {
        const record = updated.get(recordId(item))
        if (record) return { ...item, evidence: { ...item.evidence, record } }
        return removed.size
          ? withDecayRow(item, pruneRemovedEdges(item.evidence.record.row, removed))
          : item
      }),
  }
  const permanent = identityLabels(identityTags)
  const insights =
    ownField(request, "insightsEnabled") === false
      ? null
      : detectInsights({
          namespace,
          at,
          records: current.records
            .filter((item) => updated.has(recordId(item)))
            .map(
              ({
                evidence: {
                  record: { row, semanticType },
                },
                lastActivated,
                activationVelocity,
              }) => {
                // @aura-issue UP-088 (docs/references/upstream-issues.md#up-088)
                const protectedTag = ownField(row.graph.record, "tags")?.some((tag) =>
                  permanent.has(tag),
                )
                return {
                  row: protectedTag ? { ...row, archiveProtected: true } : row,
                  semanticType,
                  lastActivated,
                  activationVelocity,
                }
              },
            ),
        })
  return { lifecycle, insights, current }
}

// @aura-source src/maintenance_service.rs:L314-L516
function discover(
  request: MaintenanceRequest,
  { current }: MaintenanceInitial,
  decide: Decide,
  prior?: Progress,
) {
  const { namespace, at, records, contradictions } = current
  const invalidations = ownField(request, "invalidations"),
    retractions = ownField(request, "retractions")
  return new DiscoveryRound(
    {
      namespace,
      at: maintenanceTime(at),
      contradictions,
      records: records.map((row) => row.evidence),
      ...(invalidations === undefined ? {} : { invalidations }),
      ...(retractions === undefined ? {} : { retractions }),
    },
    decide,
    prior?.round,
  )
}

function stage<T>(name: string, run: () => T) {
  return Effect.try({
    try: run,
    catch: () => new AlgorithmError({ reason: "Maintenance failed during " + name }),
  })
}

// @aura-source src/aura.rs:L6490-L6608
function execute(req: MaintenanceRequest, decide: Decide, previous?: Progress) {
  return Effect.suspend(() => {
    let round: DiscoveryRound | undefined
    const layer = Layer.succeed(AuraMaintenance, {
      initializeCycle: (input) => stage("initialization", () => initialize(input)),
      discoverCycle: (initial) =>
        stage("discovery", () => {
          round = discover(req, initial, decide, previous)
          const { belief, concept, causal, policy, feedback, stability } = round
          return { belief: belief.report, concept, causal, policy, feedback, stability }
        }),
      finishCycle: (initial) =>
        stage("post-discovery", () => previewPostDiscovery(initial.current)),
      summarizeCycle: (initial, discovery, post) =>
        stage("reflection", () => {
          if (!round) throw new Error("Missing discovery")
          if (post.removedIds.length) {
            round = new DiscoveryRound(
              {
                namespace: round.belief.namespace,
                at: round.belief.at,
                records: [],
                contradictions: [],
              },
              () => [],
              round,
            )
          }
          return summarizeCycle(
            req.window.records.length,
            initial,
            discovery,
            post,
            round,
            previous?.history ?? [],
          )
        }),
    })
    return maintenancePass(req).pipe(
      Effect.provide(layer),
      Effect.flatMap((report) =>
        stage("snapshot", () => {
          if (!round) throw new Error("Missing discovery")
          return new MaintenanceRun(token, req, report, {
            round,
            history: [...(previous?.history ?? []), report.current].slice(-32),
          })
        }),
      ),
    )
  })
}

export class MaintenanceRun {
  readonly #state: Progress
  readonly namespace: string
  readonly cycle: string
  readonly report: MaintenanceReport

  constructor(
    key: typeof token,
    request: MaintenanceRequest,
    report: MaintenanceReport,
    state: Progress,
  ) {
    if (key !== token) throw new TypeError("Use previewMaintenance")
    this.#state = state
    this.cycle = request.cycle
    this.namespace = request.window.namespace
    this.report = freezeProjection(report)
    Object.freeze(this)
  }

  invalidations() {
    return this.#state.round.invalidations()
  }
  policyRetractions() {
    return this.#state.round.policyRetractions()
  }

  static preview(
    this: void,
    input: MaintenanceRequest,
    decide: Decide,
    previous?: MaintenanceRun,
  ): Effect.Effect<MaintenanceRun, InputError | AlgorithmError> {
    try {
      const prior = previous === undefined ? undefined : previous.#state
      if (typeof decide !== "function") throw new TypeError("Missing winner adjudication")
      return execute(readRequest(input, previous), decide, prior)
    } catch {
      return Effect.fail(new InputError({ reason: "Invalid maintenance request or history" }))
    }
  }
}

/** Preview one authorized namespace. Supply a complete new window to each subsequent run. */
export const previewMaintenance = MaintenanceRun.preview
