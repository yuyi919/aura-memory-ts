import { expect, test } from "vite-plus/test"
import direct from "../../../fixtures/golden/phase-2/associative.json" with { type: "json" }
import pages from "../../../fixtures/golden/phase-2/associative-page.json" with { type: "json" }
import { TagPostings, TagAssociations, autoConnect, type GraphEdges } from "../src/association.ts"
import { compareUtf8 } from "../src/lexical.ts"

type Seed = { readonly namespace: string; readonly id: string }
type Edge = { readonly id: string; readonly bits: number; readonly kind: string | null }
type Scopes = Map<string, Map<string, GraphEdges>>

function decode(edges: readonly Edge[]): GraphEdges {
  const view = new DataView(new ArrayBuffer(4))
  const connections = new Map<string, number>()
  const connectionTypes = new Map<string, string>()
  for (const { id, bits, kind } of edges) {
    view.setUint32(0, bits)
    connections.set(id, view.getFloat32(0))
    if (kind !== null) connectionTypes.set(id, kind)
  }
  return { connections, connectionTypes }
}

function encode({ id, namespace }: Seed, links: GraphEdges) {
  const view = new DataView(new ArrayBuffer(4))
  const connections = Array.from(links.connections, ([target, weight]) => {
    view.setFloat32(0, weight)
    return { id: target, bits: view.getUint32(0), kind: links.connectionTypes.get(target) ?? null }
  })
  expect(links.connectionTypes.size).toBe(connections.filter((e) => e.kind !== null).length)
  return { id, namespace, connections: connections.sort((a, b) => compareUtf8(a.id, b.id)) }
}

function bucket(scopes: Scopes, namespace: string) {
  const existing = scopes.get(namespace)
  if (existing) return existing
  const rows = new Map<string, GraphEdges>()
  scopes.set(namespace, rows)
  return rows
}
function lookup(scopes: Scopes, row: Seed) {
  const data = scopes.get(row.namespace)?.get(row.id)
  if (!data) throw new Error("missing test record")
  return data
}

test("the Rust examples cover both hash orders and one-way links at capacity", () => {
  expect(direct.cases).toHaveLength(25)
  const atLimit = direct.cases.filter((row) => row.name.startsWith("last-slot-"))
  expect(atLimit.map((row) => row.expected.incoming.connections[0]?.id)).toEqual(["a", "b"])
  expect(direct.cases.find((row) => row.name === "full-reverse")?.expected.connected).toBe(1)
  expect(direct.cases.find((row) => row.name === "full-incoming")?.expected.connected).toBe(0)
})

test.each(direct.cases)(
  "matches Rust weights, types and changed peers for $name",
  ({ input, expected }) => {
    const scopes: Scopes = new Map()
    const postings = new TagPostings()
    for (const { tag, entries } of input.index)
      for (const entry of entries) postings.add(tag, entry)
    for (const row of input.existing)
      bucket(scopes, row.namespace).set(row.id, decode(row.connections))
    const { incoming, tags, total } = input
    const initial = decode(incoming.connections)
    const counts = postings.candidates({ ...incoming, tags }, total)
    const { links, connected } = autoConnect(
      incoming.id,
      initial,
      counts,
      bucket(scopes, incoming.namespace),
    )
    expect(encode(incoming, initial)).toStrictEqual(incoming)
    expect({
      connected,
      incoming: encode(incoming, links),
      existing: input.existing.map((row) => encode(row, lookup(scopes, row))),
    }).toStrictEqual(expected)
  },
)

test.each(pages.cases)(
  "matches the complete graph after real Aura writes for $name",
  ({ input, expected }) => {
    const index = new TagAssociations()
    const scopes: Scopes = new Map()
    for (const record of input.documents) {
      const rows = bucket(scopes, record.namespace)
      rows.set(record.id, index.insert(record, decode([]), rows))
    }
    expect(
      input.documents.map(({ namespace, id, tags }) => {
        const { connections, connectionTypes } = lookup(scopes, { namespace, id })
        expect(connectionTypes.size).toBe(connections.size)
        return {
          namespace,
          id,
          tags,
          connections: Array.from(connections, ([target, weight]) => ({
            id: target,
            weight,
            type: connectionTypes.get(target),
          })).sort((a, b) => compareUtf8(a.id, b.id)),
        }
      }),
    ).toStrictEqual(expected.nodes)
  },
)

test("the chosen first fifty survive a full posting without contaminating any other record", () => {
  const index = new TagAssociations()
  const rows = new Map<string, GraphEdges>()
  for (let i = 0; i < 104; i++) {
    const row = { namespace: "n", id: "id-" + i, content: "x", tags: i < 51 ? ["tag-" + i] : [] }
    rows.set(row.id, index.insert(row, decode([]), rows))
  }
  const incoming = {
    namespace: "n",
    id: "new",
    content: "y",
    tags: Array.from({ length: 50 }, (_, i) => "tag-" + i),
  }
  // Double the first posting's membership without exceeding the 50-tag input limit.
  const other = { namespace: "n", id: "peer", content: "z", tags: ["tag-0"] }
  rows.set(other.id, index.insert(other, decode([]), rows))
  const links = index.insert(incoming, decode([]), rows)
  expect(links.connections.size).toBe(50)
  expect([...links.connections.keys()]).toStrictEqual([
    "id-0",
    "peer",
    ...Array.from({ length: 48 }, (_, i) => "id-" + (i + 1)),
  ])
  expect(rows.get("id-49")?.connections.has("new")).toBe(false)
  expect(rows.get("peer")?.connections.has("new")).toBe(true)
})
