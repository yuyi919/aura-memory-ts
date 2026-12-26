import type { InsightRecord, InsightWindow } from "../src/index.ts"
import { readF32 } from "./float-fixture.ts"

type RawRecord = {
  id: string
  content: string
  namespace: string
  level: number
  tags: string[]
  semanticType: string
  strengthHex: string
  activationCount: number
  lastActivated: number
  activationVelocityHex: string
  salienceHex: string
  connections: { id: string; weightHex: string }[]
  connectionTypes: { id: string; kind: string }[]
  causedById: string | null
}
export function insightInput({ at, records }: { at: number; records: RawRecord[] }): InsightWindow {
  return {
    at,
    namespace: "one",
    records: records.map((r) => ({
      semanticType: r.semanticType,
      lastActivated: r.lastActivated,
      activationVelocity: readF32(r.activationVelocityHex),
      row: {
        pinned: false,
        supersededAt: null,
        archiveProtected: false,
        graph: {
          record: { id: r.id, namespace: r.namespace, content: r.content, tags: r.tags },
          sourceType: "recorded",
          level: r.level,
          activationCount: r.activationCount,
          strength: readF32(r.strengthHex),
          salience: readF32(r.salienceHex),
          connections: r.connections.map(({ id, weightHex }) => ({
            id,
            weight: readF32(weightHex),
          })),
          connectionTypes: r.connectionTypes,
          ...(r.causedById === null ? {} : { causedById: r.causedById }),
        },
      },
    })),
  }
}

export const clock = 1_800_000_000
export function insightNode(
  id: string,
  options: {
    level?: number
    tags?: string[]
    content?: string
    strength?: number
    activationCount?: number
    semanticType?: string
    lastActivated?: number
    activationVelocity?: number
    salience?: number
    parent?: string
    edges?: [string, number, string?][]
  } = {},
): InsightRecord {
  const { edges = [], parent } = options
  return {
    semanticType: options.semanticType ?? "event",
    activationVelocity: options.activationVelocity ?? 0,
    lastActivated: options.lastActivated ?? clock,
    row: {
      pinned: false,
      archiveProtected: false,
      supersededAt: null,
      graph: {
        record: { id, namespace: "one", content: options.content ?? id, tags: options.tags ?? [] },
        sourceType: "recorded",
        level: options.level ?? 1,
        strength: options.strength ?? 0.5,
        salience: options.salience ?? 0,
        activationCount: options.activationCount ?? 0,
        connections: edges.map(([id, weight]) => ({ id, weight })),
        connectionTypes: edges.flatMap(([id, , kind]) =>
          kind === undefined ? [] : [{ id, kind }],
        ),
        ...(parent === undefined ? {} : { causedById: parent }),
      },
    },
  }
}
export function windowOf(...records: InsightRecord[]): InsightWindow {
  return { namespace: "one", at: clock, records }
}
