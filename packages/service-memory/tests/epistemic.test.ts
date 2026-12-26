import { expect, test } from "vite-plus/test"
import {
  reviewEpistemicSignals,
  inspectMemoryDynamics,
  type EpistemicRecord,
  type EpistemicReview,
} from "../src/index.ts"
import batches from "../../../fixtures/golden/phase-4/epistemic-batches.json" with { type: "json" }
import golden from "../../../fixtures/golden/phase-4/epistemic-signals.json" with { type: "json" }
import { readF32, f32Hex } from "./float-fixture.ts"

type Sample = (typeof golden.cases)[number]["input"] | (typeof golden.observations)[number]["input"]

function fromRust(sample: Sample): EpistemicRecord[] {
  return sample.records.map((r) => ({
    row: {
      graph: {
        record: { id: r.id, content: r.id, namespace: sample.namespace, tags: r.tags },
        strength: readF32(r.strength),
        sourceType: "recorded",
        level: r.level,
        activationCount: r.activationCount,
        connections: r.connections.map((c) => ({ id: c.id, weight: readF32(c.weight) })),
        connectionTypes: r.connectionTypes,
      },
      pinned: false,
      archiveProtected: false,
      supersededAt: null,
    },
    semanticType: r.semanticType,
    confidence: readF32(r.confidence),
    volatility: readF32(r.volatility),
    supportMass: r.supportMass,
    conflictMass: r.conflictMass,
    ...("previousConfidence" in r && typeof r.previousConfidence === "string"
      ? { previousConfidence: readF32(r.previousConfidence) }
      : {}),
  }))
}

function asBits({ records, report }: EpistemicReview) {
  return {
    report,
    records: records.map((s) => ({
      ...s,
      health: f32Hex(s.health),
      volatility: f32Hex(s.volatility),
    })),
  }
}

for (const { name, input, expected } of golden.cases) {
  test("Rust epistemic signals " + name, () => {
    const { namespace, rounds } = input
    let records = fromRust(input)
    expect(expected).toHaveLength(rounds)
    for (const step of expected) {
      const result = reviewEpistemicSignals({ namespace, records: records.toReversed() })
      expect(asBits(result)).toStrictEqual(step)
      records = records.map((row, i) => {
        const next = result.records[i]
        if (!next || next.id !== row.row.graph.record.id)
          throw new Error("Unexpected signal identity")
        return {
          ...row,
          supportMass: next.supportMass,
          conflictMass: next.conflictMass,
          volatility: next.volatility,
        }
      })
    }
  })
}

for (const { name, input, issue, expected, reflected } of golden.observations) {
  test(issue + " preserve raw epistemic behavior " + name, () => {
    const records = fromRust(input)
    const original = expected[0]
    if (!original) throw new Error("Missing observation")
    const result = reviewEpistemicSignals({ namespace: input.namespace, records })
    if (issue === "UP-084" || issue === "UP-085") {
      const { totalSupportLinks, totalConflictLinks } = original.report
      expect(totalSupportLinks + totalConflictLinks).toBe(records.length)
      expect(result.report).toStrictEqual({
        totalSupportLinks: 0,
        totalConflictLinks: 0,
        volatileRecords: 0,
        updatedRecords: 0,
      })
      return
    }
    if (issue === "UP-086") {
      expect(original.report.totalConflictLinks).toBe(1)
      expect(reflected).toStrictEqual({
        promoted: 1,
        blockedConflict: 1,
        levels: [
          { id: "a", level: 3 },
          { id: "b", level: 2 },
        ],
      })
      expect(result.report.totalConflictLinks).toBe(2)
      for (const [i, signal] of result.records.entries()) {
        const entry = records[i]
        if (!entry || entry.row.graph.record.id !== signal.id)
          throw new Error("Unexpected conflict identity")
        const graph = entry.row.graph
        const dynamics = inspectMemoryDynamics({
          level: graph.level,
          activationCount: graph.activationCount,
          strength: graph.strength,
          pinned: false,
          semanticType: entry.semanticType,
          tags: graph.record.tags ?? [],
          connectionCount: graph.connections.length,
          salience: 0,
          conflictMass: signal.conflictMass,
          volatility: signal.volatility,
        })
        expect(dynamics.autoPromotionBlock).toBe("conflicting_evidence")
        expect(signal.supportMass).toBe(0)
      }
      return
    }
    expect(issue).toBe("UP-087")
    expect(original.records[0]?.volatility).toBe("00000000")
    expect(result.records[0]?.volatility).toBe(Math.fround(0.3))
  })
}

for (const { name, input, expected } of batches.cases) {
  test("Rust epistemic batch " + name, () => {
    const { namespace, copies, roles } = input
    const rows = roles.flatMap(({ prefix, tags, level, semanticType, edge }) =>
      Array.from({ length: copies }, (_, i) => {
        const suffix = "-" + String(i).padStart(4, "0")
        const id = prefix + suffix
        return {
          semanticType,
          confidence: 1,
          volatility: 0,
          supportMass: 0,
          conflictMass: 0,
          row: {
            pinned: false,
            archiveProtected: false,
            supersededAt: null,
            graph: {
              record: { namespace, id, content: id, tags: [...tags, "local-" + i] },
              level,
              strength: 1,
              activationCount: 0,
              sourceType: "recorded",
              connections: edge ? [{ id: edge.peer + suffix, weight: 0.5 }] : [],
              connectionTypes: edge ? [{ id: edge.peer + suffix, kind: edge.kind }] : [],
            },
          },
        }
      }),
    )
    const signals = expected.signals.flatMap(({ prefix, ...signal }) =>
      Array.from({ length: copies }, (_, i) => ({
        id: prefix + "-" + String(i).padStart(4, "0"),
        ...signal,
      })),
    )
    const result = reviewEpistemicSignals({ namespace, records: rows.toReversed() })
    expect(asBits(result)).toStrictEqual({ report: expected.report, records: signals })
  })
}
