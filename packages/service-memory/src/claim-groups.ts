import { encodeUtf8 } from "@aura-memory/shared"
import { Schema } from "effect"
import { clusterSdr } from "./claim-clusters.ts"
import { isAlive } from "./dynamics.ts"
import { readEpistemicRows } from "./epistemic.ts"
import { ClaimWindow, type ClaimGroup, type EpistemicRecord } from "./generated/memory.ts"
import { compareUtf8 } from "./lexical.ts"
import { dataFields, ownField } from "./list-input.ts"
import { hasText } from "./model.ts"
import { SdrEncoder } from "./sdr.ts"

const decode = Schema.decodeUnknownSync(
  Schema.Struct({ ...ClaimWindow.fields, records: Schema.Unknown }),
  { onExcessProperty: "error" },
)
const sdr = new SdrEncoder()
type Bucket = {
  namespace: string
  tags: string[]
  semanticType: string
  byContent: Map<string, string[]>
}

function stringList(texts: readonly string[]) {
  return "[" + texts.map((s) => JSON.stringify(s)).join(",") + "]"
}

// @aura-source src/aura.rs:L6452-L6476
// @aura-source src/record.rs:L286-L303
// @aura-source src/belief.rs:L635-L647
// @aura-source src/belief.rs:L1379-L1406
function buckets(records: readonly EpistemicRecord[], at: number) {
  const groups = new Map<string, Bucket>()
  for (const {
    row: { graph },
    semanticType,
  } of records) {
    const { record, strength } = graph
    const { namespace, id, content } = record
    const start = ownField(record, "validFrom")
    const end = ownField(record, "validUntil")
    if (
      (start !== undefined && at < start) ||
      (end !== undefined && at >= end) ||
      !isAlive(strength)
    )
      continue
    if (content.length < 10 && encodeUtf8(content).length < 10) continue
    // @aura-issue UP-067 (docs/references/upstream-issues.md#up-067)
    const tags = [...new Set((ownField(record, "tags") ?? []).filter(hasText))]
      .sort(compareUtf8)
      .slice(0, 3)
    if (!tags.length) continue
    // @aura-issue UP-097 (docs/references/upstream-issues.md#up-097)
    const key = stringList([namespace, semanticType, ...tags])
    const current = groups.get(key) ?? {
      namespace,
      tags,
      semanticType,
      byContent: new Map<string, string[]>(),
    }
    const ids = current.byContent.get(content) ?? []
    ids.push(id)
    current.byContent.set(content, ids)
    groups.set(key, current)
  }
  return groups
}

// @aura-source src/maintenance_service.rs:L204-L243
// @aura-source src/belief.rs:L1437-L1477
// @aura-source src/belief.rs:L1516-L1544
export function groupMaintenanceClaims(input: ClaimWindow): readonly ClaimGroup[] {
  const { namespace, at, records } = decode(dataFields(input))
  const rows = readEpistemicRows({ namespace, records })
  return groupClaimRows(rows, at)
}

export function groupClaimRows(
  rows: readonly EpistemicRecord[],
  at: number,
): readonly ClaimGroup[] {
  const result: ClaimGroup[] = []
  for (const [bucket, { namespace, semanticType, tags, byContent }] of buckets(rows, at)) {
    // @aura-issue UP-096 (docs/references/upstream-issues.md#up-096)
    const unique = [...byContent.entries()]
    if (unique.length === 1 && unique[0]?.[1].length === 1) continue
    const clusters = clusterSdr(unique.map(([text]) => sdr.encode(text, false)))
    for (const members of clusters) {
      const recordIds = members
        .flatMap((i) => {
          const item = unique[i]
          if (!item) throw new Error("Missing claim member")
          return item[1]
        })
        .sort(compareUtf8)
      if (recordIds.length < 2) continue
      // @aura-issue UP-098 (docs/references/upstream-issues.md#up-098)
      const key = "[" + bucket + "," + stringList(recordIds) + "]"
      result.push({ key, namespace, semanticType, tags: tags.slice(), recordIds })
    }
  }
  return result.sort((a, b) => compareUtf8(a.recordIds[0] ?? "", b.recordIds[0] ?? ""))
}
