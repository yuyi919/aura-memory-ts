import { expect, test } from "vite-plus/test"
import { groupMaintenanceClaims, type EpistemicRecord, type ClaimWindow } from "../src/index.ts"
import { clusterSdr } from "../src/claim-clusters.ts"
import { SdrEncoder, tanimoto } from "../src/sdr.ts"
import diagnostics from "../../../fixtures/golden/phase-4/claim-diagnostics.json" with { type: "json" }
import { f32Hex } from "./float-fixture.ts"

const topic = "The observatory stores photometry logs in a green cabinet."
const otherTopic = "季度财务报销票据的审批已被取消，请退还全部款项。"
function claim(
  id: string,
  content = topic,
  tags: readonly string[] = ["topic"],
  semanticType = "fact",
): EpistemicRecord {
  return {
    row: {
      graph: {
        record: { id, namespace: "ops", content, tags },
        sourceType: "recorded",
        strength: 0.8,
        level: 1,
        activationCount: 0,
        connections: [],
        connectionTypes: [],
      },
      pinned: true,
      archiveProtected: false,
      supersededAt: null,
    },
    semanticType,
    confidence: 1,
    supportMass: 0,
    conflictMass: 0,
    volatility: 0,
  }
}
function claims(records: readonly EpistemicRecord[], options: Partial<ClaimWindow> = {}) {
  return groupMaintenanceClaims({ namespace: "ops", at: 100, records, ...options })
}

function joined(bits: readonly Uint16Array[]) {
  return clusterSdr(bits).filter((group) => group.length > 1)
}

for (const {
  input: { span, shared },
  expected,
} of diagnostics.cases) {
  test("Rust SDR claim threshold " + shared + "/" + span, () => {
    const end = Math.floor((span + shared) / 2)
    const a = Uint16Array.from({ length: end }, (_, i) => i)
    const b = Uint16Array.from({ length: span - end + shared }, (_, i) => i + end - shared)
    expect(f32Hex(tanimoto(a, b))).toBe(expected.score)
    expect(joined([a, b])).toStrictEqual(expected.groups ? [[0, 1]] : [])
    const many = [...Array.from({ length: 17 }, (_, i) => Uint16Array.of(40000 + i)), a, b]
    expect(joined(many)).toStrictEqual(expected.groups ? [[17, 18]] : [])
  })
}

for (const { name, input, expected, issue } of diagnostics.observations) {
  test(issue + " original " + name, () => {
    if (issue === "UP-099" && input.other !== undefined && expected.groups !== undefined) {
      const encoder = new SdrEncoder()
      const score = tanimoto(encoder.encode(input.first), encoder.encode(input.other))
      expect(f32Hex(score)).toBe(expected.score)
      expect(score > 0.15 && score < 0.6).toBe(true)
      expect(expected.groups).toBe(1)
      expect(claims([claim("a", input.first), claim("b", input.other)])).toHaveLength(
        expected.groups,
      )
      return
    }
    if (issue !== "UP-096" || !input.before || !input.after || !expected.initial || !expected.cold)
      throw new Error("Missing update diagnostics")
    const count = name === "join" ? 0 : 1
    expect(expected.initial).toStrictEqual({
      computed: 2,
      reused: 0,
      beliefs: count,
      grouped: count === 1,
    })
    expect(expected.warm).toStrictEqual({ ...expected.initial, computed: 0, reused: 2 })
    expect(expected.cold).toStrictEqual({
      computed: 2,
      reused: 0,
      beliefs: 1 - count,
      grouped: !count,
    })
    const a = claim("a", input.first)
    expect(claims([a, claim("b", input.before)])).toHaveLength(count)
    const edited = claims([a, claim("b", input.after)])
    expect(edited).toHaveLength(expected.cold.beliefs)
    expect(edited).toStrictEqual(claims([claim("b", input.after), claim("a", input.first)]))
  })
}

test("UP-097 tag delimiters cannot join independent claims or discard meaningful tags", () => {
  expect(claims([claim("a", topic, ["x,y"]), claim("b", topic, ["x", "y"])])).toHaveLength(0)
  expect(claims([claim("a", topic, ["x:y"], "z"), claim("b", topic, ["x"], "y:z")])).toHaveLength(0)
  const pair = (tags: string[]) => claims([claim("a", topic, tags), claim("b", topic, tags)])
  expect(pair(["x::y"])).toHaveLength(1)
  expect(pair(["x,y"])[0]?.key === pair(["x", "y"])[0]?.key).toBe(false)
  expect(pair([" "])).toHaveLength(0)
  expect(pair(["x", "x", "a", "c", "d", " "])[0]?.tags).toStrictEqual(["a", "c", "d"])
})

test("UP-098 unrelated clusters never inherit each other's key after a change", () => {
  const a = claim("a"),
    b = claim("b"),
    x = claim("x", otherTopic),
    y = claim("y", otherTopic)
  const left = claims([a, b]),
    right = claims([x, y])
  const together = claims([x, b, a, y])
  expect(left).toHaveLength(1)
  expect(right).toHaveLength(1)
  expect(together).toStrictEqual([...left, ...right])
  expect(claims([b, y, x, a])).toStrictEqual(together)
  expect(together[0]?.key === together[1]?.key).toBe(false)
  expect(claims([a, b, claim("c")])[0]?.key === left[0]?.key).toBe(false)
})

test("current scope and the half-open business interval decide membership", () => {
  const a = claim("a"),
    b = claim("b")
  const window = {
    ...b,
    row: {
      ...b.row,
      graph: { ...b.row.graph, record: { ...b.row.graph.record, validFrom: 100, validUntil: 101 } },
    },
  }
  expect(claims([a, window], { at: 99.99 })).toHaveLength(0)
  expect(claims([a, window], { at: 100 })).toHaveLength(1)
  expect(claims([a, window], { at: 101 })).toHaveLength(0)
  expect(() => claims([a, window], { namespace: "other", at: 101 })).toThrow()
  expect(() => claims([a, a])).toThrow()
  expect(() => claims([claim("a\0b")])).toThrow()
  expect(() => claims([], { at: NaN })).toThrow()
})

test("only own fields select members, and returned membership cannot mutate input", () => {
  const literals = ["x"]
  const rows = [claim("a", topic, literals), claim("b", topic, literals)]
  const prior = JSON.stringify(rows)
  const saved = Object.getOwnPropertyDescriptor(Object.prototype, "validUntil")
  let reads = 0
  try {
    Object.defineProperty(Object.prototype, "validUntil", {
      configurable: true,
      get() {
        reads++
        return 0
      },
    })
    const result = claims(rows)
    expect(result).toHaveLength(1)
    expect(result[0]?.tags === literals).toBe(false)
  } finally {
    if (saved) Object.defineProperty(Object.prototype, "validUntil", saved)
    else Reflect.deleteProperty(Object.prototype, "validUntil")
  }
  const bad = Object.defineProperty(claim("late"), "semanticType", {
    get() {
      reads++
      return "fact"
    },
  })
  expect(() => claims([...rows, bad])).toThrow()
  expect(reads).toBe(0)
  expect(JSON.stringify(rows)).toBe(prior)
})

test("a sparse bridge beyond 4096 positions preserves connected components and skips empty SDRs", () => {
  const bits = Array.from({ length: 4100 }, (_, i) => Uint16Array.of(i))
  bits[4096] = Uint16Array.of(0, 1)
  bits[4097] = Uint16Array.of(1, 2)
  bits[4098] = new Uint16Array()
  bits[4099] = new Uint16Array()
  expect(joined(bits)).toStrictEqual([[0, 1, 2, 4096, 4097]])
})

test("a late member of a preconnected group can bridge a second indexing block", () => {
  const rows = Array.from({ length: 4100 }, () => Uint16Array.of(0))
  rows[1] = Uint16Array.of(1)
  rows[4099] = Uint16Array.of(0, 1)
  expect(joined(rows)).toStrictEqual([[...rows.keys()]])
})

test("sampled groups can be connected by nonrepresentative records only", () => {
  const left = Uint16Array.of(0, 1, 2, 3)
  const right = Uint16Array.of(4, 5, 6, 7)
  const middle1 = Uint16Array.of(0, 1, 8, 9)
  const middle2 = Uint16Array.of(4, 5, 8, 9)
  const isolated = Uint16Array.of(65535)
  const rows = [left, right, ...Array.from({ length: 10 }, () => isolated), middle1, middle2]
  expect(joined(rows)).toStrictEqual([[0, 1, 12, 13], Array.from({ length: 10 }, (_, i) => i + 2)])
})
