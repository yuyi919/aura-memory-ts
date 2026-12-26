import { Schema } from "effect"
import { WinnerVerdict } from "./generated/memory.ts"
import { dataFields, dataList } from "./list-input.ts"

const decode = Schema.decodeUnknownSync(WinnerVerdict, { onExcessProperty: "error" })

// @aura-source src/belief.rs:L168-L206
// @aura-issue UP-105 (docs/references/upstream-issues.md#up-105)
export function readVerdicts(input: unknown) {
  const result = new Map<string, WinnerVerdict>()
  for (const row of dataList(input)) {
    const v = decode(dataFields(row))
    if (result.has(v.beliefId)) throw new TypeError("Duplicate winner verdict")
    result.set(v.beliefId, v)
  }
  return result
}

export function currentVerdict(
  verdicts: ReadonlyMap<string, WinnerVerdict>,
  identity: Pick<WinnerVerdict, "beliefId" | "namespace">,
  winnerId: string,
) {
  const v = verdicts.get(identity.beliefId)
  if (!v || v.namespace !== identity.namespace || v.winnerId !== winnerId)
    throw new TypeError("Missing or stale winner verdict")
  return v
}
