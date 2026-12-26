import { expect, test } from "vite-plus/test"
import ambiguity from "../../../fixtures/golden/phase-4/policy-ambiguity.json" with { type: "json" }
import {
  CausalHistory,
  resolveBelief,
  discoverConcepts,
  type PolicyInput,
  type PolicyOrigin,
  type CausalRecord,
  type CausalLinks,
} from "../src/index.ts"
import { f32Hex } from "./float-fixture.ts"

function sampleInput(kind: string): PolicyInput {
  const namespace = "one"
  const ids = [
    "c",
    "p0",
    "p1",
    ...(kind === "conflict" ? ["n0", "n1"] : kind === "member" || kind === "pair" ? ["extra"] : []),
  ]
  const at = kind === "conflict" ? 1600000 : kind === "member" ? 2400000 : 800000
  const records = ids.map((id) => {
    const negative = id.startsWith("n")
    const effect = negative || id.startsWith("p")
    return {
      id,
      namespace,
      createdAt:
        id === "c"
          ? 0
          : id === "extra"
            ? kind === "pair"
              ? 0
              : 2400000
            : negative
              ? 1600000
              : 800000,
      strength: 0.5,
      content: id,
      semanticType: "event",
      tags: id === "c" && kind === "tags" ? ["z", "a"] : ["daily"],
      ...(effect ? { metadataOutcome: negative ? "negative" : "positive" } : {}),
    }
  })
  const links = records
    .filter((r) => r.metadataOutcome)
    .map(({ id }) => ({
      namespace,
      recordId: id,
      causedById: kind === "pair" && id === "p1" ? "extra" : "c",
      connections: [],
      connectionTypes: [],
    }))
  const confidence = (id: string) => (id === "c" && kind === "member" ? 0.25 : 1)
  const origins: PolicyOrigin[] = ids.map((id) => ({
    namespace,
    id,
    confidence: confidence(id),
    sourceType:
      (id === "p1" && kind === "trust") || (id === "extra" && kind === "member")
        ? "generated"
        : "recorded",
  }))
  const beliefs = ["C", "P", ...(kind === "conflict" ? ["N"] : [])].map((beliefId) => {
    const options = {
      group: {
        namespace,
        beliefId,
        at,
        evidence: records
          .filter(
            (r) =>
              r.id.startsWith(beliefId.toLowerCase()) || (r.id === "extra" && beliefId === "C"),
          )
          .map(({ id, createdAt }) => ({
            namespace,
            id,
            createdAt,
            confidence: confidence(id),
            conflictMass: 0,
            supportMass: kind === "concept" ? 4 : 0,
          })),
      },
      contradictions: [],
      opposingIds: [],
      previous: null,
    }
    const first = resolveBelief(options)
    if (kind !== "concept" || !first.winnerId) return first
    return resolveBelief({
      ...options,
      previous: { namespace, beliefId, winnerId: first.winnerId, stability: first.stability },
    })
  })
  return { at, window: { namespace, records, links }, origins, beliefs, concepts: [] }
}

function prepareHistory(input: PolicyInput) {
  const history = new CausalHistory(input.window.namespace)
  history.discover(
    input.window,
    input.beliefs,
    input.window.records.some((r) => r.id === "n0") ? "ExplicitTrusted" : "StrictRepeatedWindows",
  )
  return history
}

for (const {
  issue,
  input: { kind: name, attempts },
  expected: outcomes,
} of ambiguity.cases) {
  test("real policy discovery " + issue + " " + name, () => {
    const input = sampleInput(name)
    const history = prepareHistory(input)
    const report = history.policyHints(input)
    const hint = report.hints[0]
    if (!hint) throw new Error("Missing hint")
    if (issue === "UP-057") {
      expect(outcomes).toStrictEqual([
        {
          action: "VerifyFirst",
          floor: "generated",
          positive: 2,
          negative: 0,
          domain: "daily",
          riskHex: "00000000",
          text: "Verify first: 'c' in domain [daily] has shown risk signals — check before proceeding.",
        },
      ])
      expect(hint.actionKind).toBe("VerifyFirst")
      expect(hint.riskScore).toBe(0)
      expect(hint.evidenceSourceFloor).toBe("generated")
      expect(hint.recommendation).toBe(
        "Verify first: 'c' in domain [daily] relies on unverified evidence — check the sources before proceeding.",
      )
    } else if (issue === "UP-060") {
      expect(outcomes).toStrictEqual([
        {
          action: "Prefer",
          causeHex: "3f200000",
          confidenceHex: "3f500000",
          floor: "recorded",
          recordIds: ["c", "p0", "p1"],
        },
      ])
      expect(hint.causeRecordIds).toStrictEqual(["c"])
      expect(hint.supportingRecordIds).toStrictEqual(["c", "extra", "p0", "p1"])
      expect(hint.evidenceSourceFloor).toBe("generated")
      expect(hint.actionKind).toBe("VerifyFirst")
      expect(f32Hex(hint.confidence)).toBe("3f500000")
    } else {
      expect(attempts).toBe(64)
      if (issue === "UP-058") {
        expect(outcomes.map((result) => ("domain" in result ? result.domain : null))).toStrictEqual(
          ["a/z", "z/a"],
        )
        expect(hint.domain).toBe("a/z")
        expect(hint.recommendation).toBe(
          "Prefer: 'c' in domain [a/z] has consistently led to positive outcomes.",
        )
      } else {
        expect(issue).toBe("UP-059")
        expect(outcomes).toStrictEqual([
          { remaining: "Avoid", strengthHex: "3f7768e8" },
          { remaining: "Prefer", strengthHex: "3f7768e8" },
        ])
        expect(report.suppressed).toBe(1)
        expect(report.stable).toBe(1)
        expect(
          report.hints.map((h) => [h.actionKind, h.state, f32Hex(h.policyStrength)]),
        ).toStrictEqual([
          ["Avoid", "Stable", "3f7768e8"],
          ["Prefer", "Suppressed", "3f7768e8"],
        ])
      }
      const reversed = {
        ...input,
        window: {
          ...input.window,
          records: input.window.records
            .toReversed()
            .map((r) => ({ ...r, tags: r.tags.toReversed() })),
          links: input.window.links.toReversed(),
        },
        origins: input.origins.toReversed(),
        beliefs: input.beliefs.toReversed(),
      }
      expect(prepareHistory(reversed).policyHints(reversed)).toStrictEqual(report)
    }
  })
}

test("both causes retain the same identity when links arrive in reverse order", () => {
  const input = sampleInput("pair")
  const history = prepareHistory(input)
  const baseline = history.policyHints(input)
  expect(baseline.hints[0]?.causeRecordIds).toStrictEqual(["c", "extra"])
  expect(
    history.policyHints({
      ...input,
      window: { ...input.window, links: input.window.links.toReversed() },
    }),
  ).toStrictEqual(baseline)
  expect(() =>
    history.policyHints({
      ...input,
      window: {
        ...input.window,
        links: input.window.links.map((r) => ({ ...r, causedById: "c" })),
      },
    }),
  ).toThrow()
})

test("only verified stable concepts linked to current winners support a policy", () => {
  const input = sampleInput("concept")
  const { namespace } = input.window
  const records = input.window.records.map((row) => ({ ...row, content: "release build toolkit" }))
  const { candidates } = discoverConcepts({
    namespace,
    at: input.at,
    records: records.map(({ id, content, tags }) => ({ id, namespace, content, tags })),
    beliefs: input.beliefs.map(
      ({ beliefId, hypotheses, state, stability, confidence, supportMass }) => ({
        beliefId,
        namespace,
        state,
        worldVerdict: "Confirmed",
        stability,
        confidence,
        supportMass,
        tags: ["daily"],
        semanticType: "event",
        recordIds: hypotheses.flatMap((h) => h.prototypeRecordIds),
      }),
    ),
  })
  const row = candidates[0]
  if (!row || row.state !== "stable") throw new Error("Expected a stable concept")
  const current = { ...input, window: { ...input.window, records }, concepts: candidates }
  const history = prepareHistory(current)
  expect(history.policyHints(current).hints[0]?.triggerConceptIds).toStrictEqual([row.id])
  for (const hidden of [
    { ...row, unverifiedBeliefIds: ["C"] },
    { ...row, state: "candidate" as const },
  ]) {
    expect(
      history.policyHints({ ...current, concepts: [hidden] }).hints[0]?.triggerConceptIds,
    ).toStrictEqual([])
  }
  for (const bad of [
    { ...row, namespace: "other" },
    { ...row, recordIds: ["ghost"] },
    { ...row, beliefIds: ["ghost"] },
    { ...row, id: "forged" },
    { ...row, semanticType: "other" },
    { ...row, supportMass: row.supportMass + 1 },
    { ...row, confidence: 0.75 },
    { ...row, abstractionScore: 0 },
    { ...row, supportMass: 0, stability: 0, confidence: 0, cohesion: 0 },
  ]) {
    expect(() => history.policyHints({ ...current, concepts: [bad] })).toThrow()
  }
})

test("read-only projection needs current discovery and respects subsequent revocation", () => {
  const input = sampleInput("normal")
  const history = new CausalHistory("one")
  expect(() => history.policyHints(input)).toThrow()
  const before = JSON.stringify(input)
  const report = history.discover(input.window, input.beliefs)
  const pattern = report.patterns[0]
  if (!pattern) throw new Error("Expected policy pattern")
  const active = history.active()
  const advice = history.policyHints(input)
  const first = advice.hints[0]
  if (!first) throw new Error("Missing policy hint")
  expect(first.triggerCausalIds).toStrictEqual([pattern.id])
  expect(first.actionKind).toBe("Prefer")
  Reflect.set(first.supportingRecordIds, 0, "changed")
  Reflect.set(pattern.causeRecordIds, 0, "changed")
  expect(history.policyHints(input).hints[0]?.supportingRecordIds).toStrictEqual(["c", "p0", "p1"])
  expect(JSON.stringify(input)).toBe(before)
  expect(history.active()).toStrictEqual(active)
  expect(history.retract(pattern, input.at)).toBe(true)
  const veto = history.invalidations()
  const empty = { hints: [], stable: 0, suppressed: 0, rejected: 0, averageStrength: 0 }
  expect(history.policyHints(input)).toStrictEqual(empty)
  history.discover({ namespace: "one", records: [], links: [] })
  expect(() => history.policyHints(input)).toThrow()
  history.discover(input.window, input.beliefs)
  expect(history.policyHints(input)).toStrictEqual(empty)
  expect(history.invalidations()).toStrictEqual(veto)
})

test("revoking a winner still counts its counterevidence but removes it from suppression", () => {
  const input = sampleInput("conflict")
  const history = prepareHistory(input)
  const avoid = history.policyHints(input).hints.find((h) => h.actionKind === "Avoid")
  const target = history.active().find((p) => p.id === avoid?.triggerCausalIds[0])
  if (!target) throw new Error("Expected an active opposing pattern")
  expect(history.invalidate(target, input.at)).toBe(true)
  const report = history.policyHints(input)
  expect(report.hints.map((h) => [h.actionKind, h.state])).toStrictEqual([["Prefer", "Stable"]])
  expect(history.invalidations()).toHaveLength(1)
})

test("policy evidence must be complete, current, in scope and cannot inject assessments", () => {
  const input = sampleInput("normal")
  const history = prepareHistory(input)
  const [first, ...rest] = input.origins
  if (!first) throw new Error("Missing origin")
  for (const origins of [
    rest,
    [first, first, ...rest],
    [...rest, { ...first, id: "other" }],
    [...rest, { ...first, namespace: "other" }],
    [...rest, { ...first, confidence: 0.1 }],
    [...rest, { ...first, sourceType: " " }],
    [...rest, { ...first, confidence: NaN }],
  ]) {
    expect(() => history.policyHints({ ...input, origins })).toThrow()
  }
  const hidden = { ...first }
  Object.defineProperty(hidden, "relayedByModel", { value: true, enumerable: false })
  expect(() => history.policyHints({ ...input, origins: [hidden, ...rest] })).toThrow()
  const injected = { ...input, assessment: { actionKind: "Prefer" } }
  expect(() => history.policyHints(injected)).toThrow()
  expect(() => new CausalHistory("other").policyHints(input)).toThrow()
  expect(() => history.policyHints({ ...input, at: input.at - 1 })).toThrow()
  expect(() => history.policyHints({ ...input, at: input.at + 1 })).toThrow()
  const stale = input.beliefs.map((b) => ({ ...b, confidence: 0.5 }))
  expect(() => history.policyHints({ ...input, beliefs: stale })).toThrow()
  const modified = stale.map((b) => ({
    ...b,
    hypotheses: b.hypotheses.map((h) => ({ ...h, confidence: 0.5 })),
  }))
  expect(() => history.policyHints({ ...input, beliefs: modified })).toThrow()
  expect(history.policyHints(input).hints[0]?.actionKind).toBe("Prefer")
})

test("read sources once, reject reentrant corrections and disregard inherited trust", () => {
  const input = sampleInput("normal")
  const history = prepareHistory(input)
  const [target] = history.active()
  const [origin, ...rest] = input.origins
  if (!target || !origin) throw new Error("Expected active pattern")
  const inherited = { ...origin }
  Reflect.deleteProperty(inherited, "sourceType")
  Object.setPrototypeOf(inherited, { sourceType: "recorded" })
  expect(() => history.policyHints({ ...input, origins: [inherited, ...rest] })).toThrow()
  let reads = 0
  const captured = {
    ...origin,
    get sourceType() {
      reads++
      return reads === 1 ? "generated" : "recorded"
    },
  }
  const report = history.policyHints({ ...input, origins: [captured, ...rest] })
  expect(report.hints[0]?.actionKind).toBe("VerifyFirst")
  expect(reads).toBe(1)
  const trigger = {
    ...origin,
    get confidence() {
      history.invalidate(target, 1)
      return 1
    },
  }
  expect(() => history.policyHints({ ...input, origins: [trigger, ...rest] })).toThrow()
  expect(history.invalidations()).toHaveLength(0)
  expect(history.policyHints(input).hints[0]?.actionKind).toBe("Prefer")
})

test("an untrusted neutral pattern does not invent adverse evidence", () => {
  const input = sampleInput("normal")
  const records = input.window.records.map((r) => ({ ...r, metadataOutcome: "unclear" }))
  const origins = input.origins
    .toReversed()
    .map((o) => ({ ...o, sourceType: o.id === "c" ? "unknown" : "retrieved" }))
  const current = { ...input, origins, window: { ...input.window, records } }
  const hint = prepareHistory(current).policyHints(current).hints[0]
  expect(hint?.actionKind).toBe("VerifyFirst")
  expect(hint?.evidenceSourceFloor).toBe("unknown")
  expect(hint?.recommendation.includes("unverified evidence")).toBe(true)
})

test("domain tags sort by count then UTF-8, and the separator cannot alias a label", () => {
  const input = sampleInput("normal")
  const history = prepareHistory(input)
  function domain(tags: string[]) {
    const records = input.window.records.map((row) => ({
      ...row,
      tags: row.id === "c" ? tags : row.tags,
    }))
    return history.policyHints({ ...input, window: { ...input.window, records } }).hints[0]?.domain
  }
  expect(domain(["𐀀", "\ue000", "z", "z"])).toBe("z/\ue000")
  expect(domain(["z/a"])).toBe("z%2Fa")
  expect(domain(["z%2Fa"])).toBe("z%252Fa")
  expect(domain(["z", "a", "z"])).toBe("z/a")
  expect(domain([" ", ""])).toBe("")
})

test("a capped concept retains the original stability-first f32 sum", () => {
  const namespace = "one:part",
    at = 800000,
    semanticType = "event",
    tags = ["daily"]
  const records: CausalRecord[] = [],
    origins: PolicyOrigin[] = [],
    links: CausalLinks[] = []
  const beliefs = Array.from({ length: 82 }, (_, i) => {
    const beliefId = "B" + String(i).padStart(3, "0")
    const effect = i === 81
    const confidence = Math.fround(0.56 + ((i * 1.2387) % 0.44))
    const evidence = Array.from({ length: effect ? 2 : 1 }, (_, part) => {
      const id = beliefId + "." + part,
        createdAt = effect ? at : 0
      records.push({
        id,
        namespace,
        tags,
        semanticType,
        content: "release build toolkit",
        createdAt,
        strength: 0.5,
        ...(effect ? { metadataOutcome: "positive" } : {}),
      })
      origins.push({ id, namespace, confidence, sourceType: "recorded" })
      if (effect)
        links.push({
          namespace,
          recordId: id,
          causedById: "B080.0",
          connections: [],
          connectionTypes: [],
        })
      return { id, namespace, confidence, createdAt, supportMass: i + 3, conflictMass: 0 }
    })
    const options = {
      group: { at, namespace, beliefId, evidence },
      contradictions: [],
      opposingIds: [],
      previous: null,
    }
    const { winnerId } = resolveBelief(options)
    if (!winnerId) throw new Error("Expected one winner")
    return resolveBelief({
      ...options,
      previous: { namespace, beliefId, winnerId, stability: i + 1 },
    })
  })
  const { candidates, seedsCapped } = discoverConcepts({
    namespace,
    at,
    records: records.map(({ id, content }) => ({ namespace, id, content, tags })),
    beliefs: beliefs.map(({ beliefId, state, stability, confidence, supportMass, hypotheses }) => ({
      beliefId,
      namespace,
      state,
      stability,
      confidence,
      supportMass,
      worldVerdict: "Confirmed",
      semanticType,
      tags,
      recordIds: hypotheses.flatMap((h) => h.prototypeRecordIds),
    })),
  })
  expect(seedsCapped).toBe(2)
  const row = candidates[0]
  if (!row) throw new Error("Expected capped concept")
  const byId = Math.fround(
    beliefs.slice(2).reduce((sum, b) => Math.fround(sum + b.confidence), 0) / 80,
  )
  expect(f32Hex(byId)).toBe("3f470d84")
  expect(f32Hex(row.confidence)).toBe("3f470d85")
  const input = {
    at,
    window: { namespace, records, links },
    beliefs,
    origins,
    concepts: candidates,
  }
  expect(prepareHistory(input).policyHints(input).hints[0]?.triggerConceptIds).toStrictEqual([
    row.id,
  ])
})
