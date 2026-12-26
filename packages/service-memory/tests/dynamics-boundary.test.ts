import { expect, test } from "vite-plus/test"
import {
  describeMemoryLevel,
  inspectMemoryDynamics,
  type MemoryDynamicsInput,
} from "../src/index.ts"
import { decodeDynamics } from "../src/model.ts"

const row = {
  level: 2,
  pinned: false,
  strength: 1,
  activationCount: 10,
  connectionCount: 0,
  tags: [],
  salience: 0,
  semanticType: "fact",
  conflictMass: 0,
  volatility: 0,
} satisfies MemoryDynamicsInput

test("later reports cannot inherit mutations to a returned level", () => {
  const info = describeMemoryLevel(2)
  if (!info) throw new Error("missing decisions level")
  Reflect.set(info, "decayRate", 0)
  expect(describeMemoryLevel(2)?.decayRate).toBe(Math.fround(0.9))
  expect(describeMemoryLevel()?.name).toBe("WORKING")
  for (const value of [NaN, Infinity, -1, 0, 1.5, 5, 256])
    expect(describeMemoryLevel(value)).toBeNull()
})

test("the two projections and current promotion evaluate the very same snapshot", () => {
  const tags = ["consequence-inconclusive", "consequence-support", "consequence-refute"]
  let reads = 0
  const before = Object.freeze({
    ...row,
    tags,
    get strength() {
      return ++reads === 1 ? 0.9 : 0.1
    },
  })
  const result = inspectMemoryDynamics(before)
  expect(reads).toBe(1)
  expect(result.canAutoPromote).toBe(true)
  expect(result.routeStrength).toBe(Math.fround(0.9))
  expect(result.legacyStrength).toBeLessThan(result.routeStrength)
  expect(tags).toEqual(["consequence-inconclusive", "consequence-support", "consequence-refute"])
  expect(inspectMemoryDynamics({ ...row, level: 4 }).legacyStrength).toBeLessThan(1)
  expect(inspectMemoryDynamics({ ...row, level: 4 }).routeStrength).toBe(1)
})

test("automatic promotion uses the current f32 strength and distinguishes eligibility and evidence", () => {
  const unsafe = {
    ...row,
    strength: 0.7,
    activationCount: 5,
    volatility: 0.2,
    conflictMass: 1,
    semanticType: "contradiction",
  }
  const working = inspectMemoryDynamics({ ...unsafe, level: 1 })
  expect(working.canAutoPromote).toBe(true)
  expect(working.routeStrength).toBeLessThan(0.7)
  expect(inspectMemoryDynamics(unsafe)).toMatchObject({
    canPromote: true,
    canAutoPromote: false,
    autoPromotionBlock: "contradiction_record",
  })
  expect(inspectMemoryDynamics({ ...unsafe, activationCount: 4 })).toMatchObject({
    canPromote: false,
    autoPromotionBlock: "insufficient_activation",
    epistemicBlock: "contradiction_record",
  })
  expect(
    inspectMemoryDynamics({ ...row, level: 3, activationCount: 20, strength: Math.fround(0.9) })
      .canAutoPromote,
  ).toBe(true)
})

test("invalid inputs cannot silently supply trusted eligibility", () => {
  for (const change of [
    { level: 5 },
    { level: 2.5 },
    { pinned: 1 },
    { volatility: -1 },
    { volatility: Infinity },
    { strength: 1.1 },
    { strength: NaN },
    { salience: Number.MAX_VALUE },
    { salience: NaN },
    { activationCount: 2 ** 32 },
    { activationCount: 0.5 },
    { connectionCount: 2 ** 53 },
    { connectionCount: -1 },
    { tags: ["\ud800"] },
    { semanticType: "\udfff" },
    { conflictMass: -1 },
    { conflictMass: 2 ** 32 },
    { conflictMass: undefined },
    { canAutoPromote: true },
  ])
    expect(() => decodeDynamics({ ...row, ...change })).toThrow()
  const forged = { ...row, canAutoPromote: true }
  expect(() => inspectMemoryDynamics(forged)).toThrow()
  expect(() => inspectMemoryDynamics({ ...row, volatility: Infinity })).toThrow()
})
