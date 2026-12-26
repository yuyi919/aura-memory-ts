import { expect, test } from "vite-plus/test"
import postSamples from "../../../fixtures/golden/phase-4/post-discovery.json" with { type: "json" }
import { previewPostDiscovery, type MaintenanceRecord } from "../src/index.ts"
import { readF32, f32Hex } from "./float-fixture.ts"
import { maintenanceRow, postWindow } from "./post-input.ts"

type PostProjection = Omit<
  MaintenanceRecord,
  "evidence" | "lastActivated" | "activationVelocity"
> & {
  id: string
  content: string
  tags: readonly string[]
  pinned: boolean
  strength: string
  salience: string
  activationCount: number
  connections: readonly { id: string; weight: string }[]
}

function loadRecord(raw: PostProjection): MaintenanceRecord {
  const { id, content, tags, pinned, strength, salience, activationCount, connections, ...meta } =
    raw
  const base = maintenanceRow(id, content)
  const {
    evidence,
    evidence: {
      record,
      record: { row },
    },
  } = base
  const graph = {
    ...row.graph,
    record: { ...row.graph.record, tags, pinned },
    activationCount,
    strength: readF32(strength),
    salience: readF32(salience),
    connections: connections.map((c) => ({ ...c, weight: readF32(c.weight) })),
  }
  return {
    ...base,
    ...meta,
    evidence: { ...evidence, record: { ...record, row: { ...row, pinned, graph } } },
  }
}

function projection(item: MaintenanceRecord): PostProjection {
  const { evidence, lastActivated, activationVelocity, ...meta } = item
  const { row } = evidence.record
  const {
    activationCount,
    strength,
    salience,
    connections,
    record: { id, content, tags, pinned },
  } = row.graph
  if (salience === undefined || tags === undefined || pinned === undefined)
    throw new Error("Lost source metadata")
  expect(row.pinned).toBe(pinned)
  expect(lastActivated).toBe(10)
  expect(activationVelocity).toBe(0)
  return {
    ...meta,
    id,
    content,
    tags,
    pinned,
    activationCount,
    strength: f32Hex(strength),
    salience: f32Hex(salience),
    connections: connections.map((c) => ({ ...c, weight: f32Hex(c.weight) })),
  }
}

for (const {
  name,
  input: { records, ...options },
  expected,
} of postSamples.cases) {
  test("Rust post-discovery survivors and current reports " + name, () => {
    const input = postWindow(...records.toReversed().map(loadRecord))
    const post = previewPostDiscovery({ ...input, ...options })
    const {
      archived,
      removedIds,
      connections,
      tasks: { reminders },
      consolidation: { merged },
    } = post
    expect({
      archived,
      removedIds,
      connections: connections.length,
      reminders,
      merged,
      records: post.records.map(projection),
    }).toStrictEqual(expected)
    expect(post.missingCompletionIds).toStrictEqual([])
    expect(removedIds).toHaveLength(merged + archived)
    expect(post.records).toStrictEqual(expected.records.map(loadRecord))
  })
}
