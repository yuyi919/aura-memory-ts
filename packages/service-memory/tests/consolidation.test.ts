// @aura-aligned src/consolidation.rs
import golden from "../../../fixtures/golden/phase-3/consolidation.json" with { type: "json" }
import { Effect } from "effect"
import { expect, test } from "vite-plus/test"
import {
  makeMaintenanceGraph,
  StorageError,
  type GraphRecord,
  type GraphFrame,
} from "../src/index.ts"
import { compareUtf8 } from "../src/lexical.ts"
import { consolidationThreshold, consolidationSoftThreshold } from "../src/consolidation.ts"

function byId(a: { readonly id: string }, b: { readonly id: string }) {
  return compareUtf8(a.id, b.id)
}

function sorted(records: Iterable<GraphRecord>) {
  return Array.from(records, (row) => ({
    ...row,
    connections: row.connections.toSorted(byId),
    connectionTypes: row.connectionTypes.toSorted(byId),
  })).sort((a, b) => byId(a.record, b.record))
}

test("hard and soft cutoffs match Rust f32 constants", () => {
  expect(consolidationThreshold).toBe(golden.threshold)
  expect(consolidationSoftThreshold).toBe(golden.softThreshold)
})

for (const { name, input, expected } of golden.cases) {
  test("Rust consolidation — " + name, async () => {
    const { namespace, records, closed } = input
    const journal: GraphFrame[] = []
    const graph = makeMaintenanceGraph(namespace, records, (frame) =>
      closed
        ? Effect.fail(new StorageError({ reason: "closed" }))
        : Effect.sync(() => {
            journal.push(frame)
          }),
    )
    const { failures, ...report } = await Effect.runPromise(graph.consolidate("compat"))
    if (closed) {
      const [z, b, a] = records
      expect(failures).toStrictEqual([
        { keepId: z?.record.id, removeId: b?.record.id, reason: "closed" },
        { keepId: z?.record.id, removeId: a?.record.id, reason: "closed" },
      ])
    } else expect(failures).toStrictEqual([])
    const { records: live, tags, aura, ngram } = graph.snapshot()
    const indexes = {
      tags: Object.fromEntries(Array.from(tags, ([k, ids]) => [k, [...ids].sort(compareUtf8)])),
      aura: Object.fromEntries(aura),
      ngram: [...ngram].sort(compareUtf8),
    }
    const replay = new Map<string, GraphRecord>(records.map((r) => [r.record.id, r]))
    const frames = journal.map((frame) => {
      expect(frame.namespace).toBe(namespace)
      for (const id of frame.deletes) expect(replay.delete(id)).toBe(true)
      for (const row of frame.upserts) replay.set(row.record.id, row)
      return {
        upserts: frame.upserts.map((row) => row.record.id).sort(compareUtf8),
        deletes: frame.deletes,
        records: sorted(replay.values()),
      }
    })
    expect({
      ...report,
      records: sorted(live),
      indexes,
      frames,
      reopened: sorted(replay.values()),
    }).toStrictEqual(expected)
  })
}
