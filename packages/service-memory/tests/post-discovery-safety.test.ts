import { expect, test } from "vite-plus/test"
import retiredIssues from "../../../fixtures/golden/phase-4/post-discovery-issues.json" with { type: "json" }
import {
  previewPostDiscovery,
  type MaintenanceRecord,
  type PostDiscoveryWindow,
} from "../src/index.ts"
import { maintenanceRow, postWindow, withGraph } from "./post-input.ts"

const nowSeconds = 1_772_280_000
const startId = "000000000001",
  viaId = "000000000002",
  taskId = "000000000003"
for (const { name, input, expected } of retiredIssues.cases) {
  test("UP-112 do not present retired or out-of-window task and connection text " + name, () => {
    const start = withGraph(maintenanceRow(startId, "Deploy payment service"), (g) => ({
      ...g,
      connections: [{ id: viaId, weight: 0.5 }],
    }))
    const via = withGraph(maintenanceRow(viaId, "Audit account roles"), (g) => ({
      ...g,
      record: {
        ...g.record,
        tags: input.cacheVia ? ["web-search-cache"] : [],
        ...(input.viaUntil === null ? {} : { validUntil: input.viaUntil }),
      },
      connections: [
        { id: startId, weight: 0.5 },
        { id: taskId, weight: 0.5 },
      ],
    }))
    const task = withGraph(
      {
        ...maintenanceRow(taskId, "Review old access request"),
        status: "active",
        dueDate: "2026-02-28",
      },
      (g) => ({
        ...g,
        record: {
          ...g.record,
          tags: ["scheduled-task", ...(input.cacheTask ? ["web-search-cache"] : [])],
          ...(input.from === null ? {} : { validFrom: input.from }),
          ...(input.until === null ? {} : { validUntil: input.until }),
        },
      }),
    )
    const result = previewPostDiscovery(postWindow(task, via, start))
    expect(result.removedIds).toStrictEqual(expected.removedIds)
    expect(result.archived).toBe(expected.archived)
    expect(expected.reminders).toStrictEqual(["Due today: Review old access request"])
    expect(expected.connections).toStrictEqual([
      "Deploy payment service ← Audit account roles → Review old access request (indirect connection)",
    ])
    expect(result.tasks.reminders).toStrictEqual(expected.taskVisible ? expected.reminders : [])
    expect(result.connections.map((edge) => edge.message)).toStrictEqual(
      expected.taskVisible && expected.viaVisible ? expected.connections : [],
    )
    const visibleIds = result.records.map((r) => r.evidence.record.row.graph.record.id)
    for (const edge of result.connections)
      for (const id of [edge.sourceId, edge.viaId, edge.targetId])
        expect(visibleIds.includes(id)).toBe(true)
  })
}

const sameFact = "The payment from Rita to Alan was 1000 credits, with signed confirmation."
function copyRow(id: string) {
  return maintenanceRow(id, sameFact)
}
const deltas: [string, (v: MaintenanceRecord) => MaintenanceRecord][] = [
  ["outcome", (v) => ({ ...v, evidence: { ...v.evidence, metadataOutcome: "negative" } })],
  ["certainty", (v) => ({ ...v, evidence: { ...v.evidence, claimCertainty: "inferred" } })],
  ["model relay", (v) => ({ ...v, evidence: { ...v.evidence, relayedByModel: false } })],
  ["creation", (v) => ({ ...v, evidence: { ...v.evidence, createdAt: 9 } })],
  [
    "confidence",
    (v) => ({
      ...v,
      evidence: { ...v.evidence, record: { ...v.evidence.record, confidence: 0.7 } },
    }),
  ],
  [
    "previous confidence",
    (v) => ({
      ...v,
      evidence: { ...v.evidence, record: { ...v.evidence.record, previousConfidence: 0.85 } },
    }),
  ],
  [
    "semantic type",
    (v) => ({
      ...v,
      evidence: { ...v.evidence, record: { ...v.evidence.record, semanticType: "decision" } },
    }),
  ],
  [
    "conflicts",
    (v) => ({
      ...v,
      evidence: { ...v.evidence, record: { ...v.evidence.record, conflictMass: 1 } },
    }),
  ],
  [
    "support",
    (v) => ({
      ...v,
      evidence: { ...v.evidence, record: { ...v.evidence.record, supportMass: 3 } },
    }),
  ],
  [
    "volatility",
    (v) => ({
      ...v,
      evidence: { ...v.evidence, record: { ...v.evidence.record, volatility: 0.1 } },
    }),
  ],
  ["last activation", (v) => ({ ...v, lastActivated: 12 })],
  ["velocity", (v) => ({ ...v, activationVelocity: 1 })],
  ["timestamp", (v) => ({ ...v, timestamp: "2026-02-28T11:00:00Z" })],
  ["creation metadata", (v) => ({ ...v, createdAtMetadata: "2026-02-28T11:00:00Z" })],
  ["completion time", (v) => ({ ...v, completedAt: "2026-02-28T11:00:00Z" })],
  ["completion flag", (v) => ({ ...v, completed: "true" })],
  ["due", (v) => ({ ...v, dueDate: "2026-02-28" })],
  ["description", (v) => ({ ...v, description: "sign the receipt" })],
  ["status", (v) => ({ ...v, status: "active" })],
  [
    "host guard",
    (v) => ({
      ...v,
      evidence: {
        ...v.evidence,
        record: { ...v.evidence.record, row: { ...v.evidence.record.row, archiveProtected: true } },
      },
    }),
  ],
  [
    "superseded",
    (v) => ({
      ...v,
      evidence: {
        ...v.evidence,
        record: { ...v.evidence.record, row: { ...v.evidence.record.row, supersededAt: 0 } },
      },
    }),
  ],
]
for (const [name, edit] of deltas)
  test("safe post-discovery preserves separate " + name, () => {
    const a = copyRow("a"),
      b = edit(copyRow("b"))
    for (const input of [postWindow(a, b), postWindow(b, a)]) {
      const result = previewPostDiscovery(input)
      expect(result.consolidation.checked).toBe(1)
      expect(result.removedIds).toHaveLength(0)
      expect(result.records).toHaveLength(2)
    }
  })

test("a safe merge retains activation and uses UTF-8 tie order without changing the input", () => {
  const a = copyRow("\ue000"),
    b = copyRow("\u{10000}")
  const expected = previewPostDiscovery(postWindow(b, a))
  expect(expected).toStrictEqual(previewPostDiscovery(postWindow(a, b)))
  expect(expected.consolidation.mergedIds).toStrictEqual(["\u{10000}"])
  expect(expected.archivedIds).toHaveLength(0)
  expect(expected.records[0]?.evidence.record.row.graph.strength).toBe(
    Math.fround(0.75 + Math.fround(0.75 * Math.fround(0.3))),
  )
  expect(a.evidence.record.row.graph.strength).toBe(0.75)
  expect(
    previewPostDiscovery({ ...postWindow(a, b), consolidationEnabled: false }).records,
  ).toHaveLength(2)
  expect(
    previewPostDiscovery({
      ...postWindow(a, b),
      contradictions: [{ left: "\ue000", right: "\u{10000}" }],
    }).records,
  ).toHaveLength(2)
})

test("a closed validity interval, incoming link, protected identity or task never grants a safe merge", () => {
  const a = copyRow("a"),
    b = copyRow("b")
  for (const tags of [["todo-item"], ["scheduled-task"], ["custom-job"], ["personal"]]) {
    const input = postWindow(
      ...[a, b].map((v) => withGraph(v, (g) => ({ ...g, record: { ...g.record, tags } }))),
    )
    expect(
      previewPostDiscovery({ ...input, taskTag: "custom-job", identityTags: ["personal"] }).records,
    ).toHaveLength(2)
  }
  const source = withGraph(maintenanceRow("c", "observation"), (g) => ({
    ...g,
    connectionTypes: [{ id: "a", kind: "related" }],
  }))
  expect(previewPostDiscovery(postWindow(source, a, b)).records).toHaveLength(3)
  const closed = [a, b].map((v) =>
    withGraph(v, (g) => ({ ...g, record: { ...g.record, validUntil: nowSeconds } })),
  )
  expect(previewPostDiscovery(postWindow(...closed)).records).toHaveLength(2)
})

test("reject role, amount, pin, unknown pin, and validity changes even in a full maintenance pass", () => {
  const a = copyRow("a"),
    b = copyRow("b")
  for (const content of [
    sameFact.replace("1000", "-1000"),
    sameFact.replace("Rita to Alan", "Alan to Rita"),
  ])
    expect(previewPostDiscovery(postWindow(a, maintenanceRow("b", content))).records).toHaveLength(
      2,
    )
  const row = b.evidence.record.row
  const pin = withGraph(
    {
      ...b,
      evidence: { ...b.evidence, record: { ...b.evidence.record, row: { ...row, pinned: true } } },
    },
    (g) => ({ ...g, record: { ...g.record, pinned: true } }),
  )
  const missing = withGraph(b, (g) => {
    const { pinned: _, ...record } = g.record
    return { ...g, record }
  })
  expect(previewPostDiscovery(postWindow(pin, a)).records).toHaveLength(2)
  expect(previewPostDiscovery(postWindow(missing, a)).records).toHaveLength(2)
  const closed = withGraph(a, (g) => ({ ...g, record: { ...g.record, validUntil: nowSeconds } }))
  const open = withGraph(b, (g) => ({ ...g, record: { ...g.record, validFrom: nowSeconds } }))
  expect(previewPostDiscovery(postWindow(closed, open)).records).toHaveLength(2)
})

test("fractional cutoff uses the same UTC instant and preserves explicit completion requirements", () => {
  const frame = withGraph({ ...copyRow("a"), status: "active", dueDate: "2026-02-25" }, (g) => ({
    ...g,
    record: { ...g.record, tags: ["review"], validUntil: nowSeconds + 0.5 },
  }))
  const input = { ...postWindow(frame), taskTag: "review" }
  const before = previewPostDiscovery({ ...input, at: "2026-02-28T04:00:00.499-08:00" })
  expect(before.tasks.overdueCount).toBe(1)
  expect(before.tasks.blockers).toHaveLength(1)
  expect(
    previewPostDiscovery({ ...input, at: "2026-02-28T12:00:00.5Z" }).tasks.reminders,
  ).toHaveLength(0)
  const done = withGraph({ ...copyRow("b"), status: "done" }, (g) => ({
    ...g,
    record: { ...g.record, tags: ["todo-item"] },
  }))
  expect(previewPostDiscovery(postWindow(done)).missingCompletionIds).toStrictEqual(["b"])
})

test("ordered reasons, unique removals and surviving projections with no input alias", () => {
  const old = withGraph(copyRow("x"), (g) => ({
    ...g,
    record: { ...g.record, tags: ["web-search-cache"] },
  }))
  const survivor = withGraph(maintenanceRow("d", "observe the payment"), (g) => ({
    ...g,
    connections: [{ id: "x", weight: 0.5 }],
    connectionTypes: [{ id: "x", kind: "related" }],
  }))
  const input = postWindow(old, copyRow("b"), survivor, copyRow("a"))
  const result = previewPostDiscovery(input)
  expect(result.consolidation.mergedIds).toStrictEqual(["b"])
  expect(result.archivedIds).toStrictEqual(["x"])
  expect(result.removedIds).toStrictEqual(["b", "x"])
  const graph = result.records.find((v) => v.evidence.record.row.graph.record.id === "d")?.evidence
    .record.row.graph
  if (!graph) throw new Error("Missing post-discovery survivor")
  expect(graph.connections).toHaveLength(0)
  expect(graph.connectionTypes).toHaveLength(0)
  Reflect.set(graph.record, "content", "untrusted")
  expect(survivor.evidence.record.row.graph.record.content).toBe("observe the payment")
  expect(survivor.evidence.record.row.graph.connections).toHaveLength(1)
})

test("malformed windows, accessors and aggregate overflow cannot partially mutate a pass", () => {
  const a = copyRow("a"),
    b = copyRow("b")
  let calls = 0
  const bad = {
    ...b,
    get dueDate() {
      calls++
      return null
    },
  }
  const noSalience = withGraph(a, (g) => {
    const { salience: _, ...other } = g
    return other
  })
  const wrong = withGraph(b, (g) => ({ ...g, record: { ...g.record, namespace: "private" } }))
  const invalid: PostDiscoveryWindow[] = [
    postWindow(a, bad),
    postWindow(a, a),
    postWindow(a, wrong),
    postWindow(noSalience, b),
    postWindow({ ...a, lastActivated: nowSeconds + 1 }),
    postWindow({ ...a, activationVelocity: 1e80 }),
    { ...postWindow(a, b), contradictions: [{ left: "a", right: "absent" }] },
    { ...postWindow(a, b), at: "2026-02-29T12:00:00Z" },
    { ...postWindow(a, b), taskTag: " " },
    { ...postWindow(a, b), records: Array<MaintenanceRecord>(2) },
    { ...postWindow(a, b), rules: [{ tag: "x", maxAgeDays: 4294967295, keepRecent: 0 }] },
    postWindow(...[a, b].map((v) => withGraph(v, (g) => ({ ...g, activationCount: 4294967295 })))),
  ]
  for (const input of invalid) expect(() => previewPostDiscovery(input)).toThrow()
  expect(calls).toBe(0)
  expect(a).toStrictEqual(copyRow("a"))
  expect(previewPostDiscovery(postWindow(a, b)).consolidation.merged).toBe(1)
})

test("inherited validity or labels cannot erase a fact that the other record distinguishes", () => {
  const noTags = withGraph(copyRow("a"), (g) => {
    const { tags: _, ...record } = g.record
    return { ...g, record }
  })
  const rows: [string, unknown, MaintenanceRecord, MaintenanceRecord][] = [
    [
      "validFrom",
      9,
      copyRow("a"),
      withGraph(copyRow("b"), (g) => ({ ...g, record: { ...g.record, validFrom: 9 } })),
    ],
    [
      "tags",
      ["distinct"],
      noTags,
      withGraph(copyRow("b"), (g) => ({ ...g, record: { ...g.record, tags: ["distinct"] } })),
    ],
  ]
  for (const [key, value, left, right] of rows) {
    expect(Object.hasOwn(Object.prototype, key)).toBe(false)
    let result
    try {
      Object.defineProperty(Object.prototype, key, { value, configurable: true, writable: true })
      result = previewPostDiscovery(postWindow(left, right))
    } finally {
      Reflect.deleteProperty(Object.prototype, key)
    }
    expect(result.removedIds).toStrictEqual([])
    expect(result.records).toStrictEqual([left, right])
  }
})

test("every merge in a sequence ignores inherited accessors", () => {
  const entries = ["a", "b", "c"].map((id) =>
    withGraph(copyRow(id), (g) => {
      const { tags: _, ...record } = g.record
      return { ...g, record }
    }),
  )
  const input = postWindow(...entries)
  for (const [key, value] of Object.entries({
    tags: ["identity"],
    validUntil: 1,
    validFrom: 20,
    auraId: "alias",
    causedById: "c",
    synthesisEnabled: false,
    taskTag: "x",
    consolidationEnabled: false,
    archivalEnabled: false,
  })) {
    expect(Object.hasOwn(Object.prototype, key)).toBe(false)
    let result,
      reads = 0
    try {
      Object.defineProperty(Object.prototype, key, {
        get() {
          reads++
          return value
        },
        configurable: true,
      })
      result = previewPostDiscovery(input)
    } finally {
      Reflect.deleteProperty(Object.prototype, key)
    }
    expect(reads).toBe(0)
    expect(result.removedIds).toStrictEqual(["b", "c"])
    expect(result.records[0]?.evidence.record.row.graph.record).toStrictEqual(
      entries[0]?.evidence.record.row.graph.record,
    )
  }
})

test("merging unlabeled duplicates cannot fabricate an archive tag", () => {
  const rows = ["a", "b"].map((id) =>
    withGraph(copyRow(id), (g) => {
      const { tags: _, ...record } = g.record
      return { ...g, record }
    }),
  )
  const input = postWindow(...rows)
  const control = previewPostDiscovery(input)
  expect(control.removedIds).toStrictEqual(["b"])
  expect(Object.hasOwn(Object.prototype, "tags")).toBe(false)
  let result
  try {
    Object.defineProperty(Object.prototype, "tags", {
      value: ["web-search-cache"],
      configurable: true,
      writable: true,
    })
    result = previewPostDiscovery(input)
  } finally {
    Reflect.deleteProperty(Object.prototype, "tags")
  }
  expect(result.archivedIds).toStrictEqual([])
  expect(result).toStrictEqual(control)
})
