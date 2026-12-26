// @aura-aligned src/graph.rs
import golden from "../../../fixtures/golden/phase-2/graph-mutations.json" with { type: "json" }
import { Effect, Schema } from "effect"
import { expect, test } from "vite-plus/test"
import {
  makeMaintenanceGraph,
  StorageError,
  type GraphFrame,
  type GraphRecord,
  type GraphSnapshot,
} from "../src/index.ts"
import { compareUtf8 } from "../src/lexical.ts"

type Row = (typeof golden.cases)[number]["input"]["records"][number]

const weights = Schema.decodeUnknownSync(Schema.Record(Schema.String, Schema.Finite))
const types = Schema.decodeUnknownSync(Schema.Record(Schema.String, Schema.String))

function load(row: Row): GraphRecord {
  const {
    namespace,
    id,
    content,
    tags,
    connections,
    connectionTypes,
    auraId,
    causedById,
    ...other
  } = row
  return {
    record: { namespace, id, content, tags },
    ...other,
    ...(auraId === null ? {} : { auraId }),
    ...(causedById === null ? {} : { causedById }),
    connections: Object.entries(weights(connections)).map(([id, weight]) => ({ id, weight })),
    connectionTypes: Object.entries(types(connectionTypes)).map(([id, kind]) => ({ id, kind })),
  }
}

function rows(records: readonly GraphRecord[]) {
  return records
    .map(({ record, connections, connectionTypes, auraId, causedById, ...other }) => ({
      ...record,
      ...other,
      auraId: auraId ?? null,
      causedById: causedById ?? null,
      connections: Object.fromEntries(connections.map(({ id, weight }) => [id, weight])),
      connectionTypes: Object.fromEntries(connectionTypes.map(({ id, kind }) => [id, kind])),
    }))
    .sort((a, b) => compareUtf8(a.id, b.id))
}

function indexes({ aura, tags, ngram }: GraphSnapshot) {
  return {
    aura: Object.fromEntries(aura),
    tags: Object.fromEntries(Array.from(tags, ([tag, ids]) => [tag, [...ids].sort(compareUtf8)])),
    ngram: [...ngram].sort(compareUtf8),
  }
}

function inputRows(input: (typeof golden.cases)[number]["input"]) {
  const records = input.records.map(load)
  if (!("transferOrder" in input)) return records
  const order = input.transferOrder
  return records.map((row) => {
    if (row.record.id !== input.removeId) return row
    const keys = new Set(order)
    if (
      keys.size !== row.connections.length ||
      keys.size !== order.length ||
      !row.connections.every(({ id }) => keys.has(id))
    )
      throw new Error("invalid traversal")
    return {
      ...row,
      connections: row.connections.toSorted((a, b) => order.indexOf(a.id) - order.indexOf(b.id)),
    }
  })
}

test("the Rust captures include both journal operations, actual failures and missing endpoints", () => {
  expect(golden.cases).toHaveLength(12)
  expect(golden.cases.filter(({ expected }) => expected.error !== null)).toHaveLength(2)
  expect(
    golden.cases
      .flatMap(({ expected }) => expected.frames)
      .map((f) => f.op)
      .sort((a, b) => a - b),
  ).toStrictEqual([3, 3, 6, 6, 6, 6, 6, 6])
})

test.each(golden.cases)(
  "matches live and replayed Rust graph states for $name",
  async ({ input, expected }) => {
    const { namespace, records, operation, keepId, removeId, closed } = input
    const initial = inputRows(input)
    const committed: GraphFrame[] = []
    const graph = makeMaintenanceGraph(namespace, initial, (frame) =>
      closed
        ? Effect.fail(new StorageError({ reason: "Cognitive store is closed" }))
        : Effect.sync(() => {
            committed.push(frame)
          }),
    )
    const before = graph.snapshot()
    expect(rows(before.records)).toStrictEqual(records)
    expect(indexes(before)).toStrictEqual(input.indexes)
    const command =
      keepId === null
        ? ({ kind: "remove", removeId } as const)
        : ({ kind: "merge", keepId, removeId } as const)
    expect(command.kind).toBe(operation)
    const error = await Effect.runPromise(
      graph
        .apply(command, "compat")
        .pipe(Effect.match({ onSuccess: () => null, onFailure: (e) => e.reason })),
    )
    const after = graph.snapshot()
    const disk = new Map(initial.map((r) => [r.record.id, r]))
    const frames = committed.map(({ namespace: scope, upserts, deletes }) => {
      expect(scope).toBe(namespace)
      for (const row of upserts) disk.set(row.record.id, row)
      for (const id of deletes) disk.delete(id)
      return {
        op: upserts.length ? 6 : 3,
        deletes,
        upserts: upserts.map((r) => r.record.id).sort(compareUtf8),
      }
    })
    expect({
      error,
      frames,
      indexes: indexes(after),
      records: rows(after.records),
      reopened: rows([...disk.values()]),
    }).toStrictEqual(expected)
    expect(rows(initial)).toStrictEqual(records)
    expect(rows(before.records)).toStrictEqual(records)
    expect(indexes(before)).toStrictEqual(input.indexes)
  },
)
