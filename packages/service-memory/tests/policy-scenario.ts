import {
  CausalHistory,
  resolveBelief,
  type PolicyInput,
  type PolicyOrigin,
  type CausalRecord,
  type CausalLinks,
} from "../src/index.ts"

function domainTag(layout: string, i: number, suffix: string): string {
  switch (layout) {
    case "single":
    case "identical":
      return "deploy"
    case "long":
      return "🔧".repeat(220) + i
    case "distinct":
      return "d" + suffix
    case "batches":
      return "d" + Math.floor(i / 4)
    case "full":
      return i < 4 ? "part' in domain [d" : "d"
    default:
      throw new Error("Unknown presentation layout")
  }
}

export function presentation(
  count: number,
  layout: string,
  kind = layout === "long" ? "untrusted" : "positive",
  prefix = "",
  at = 800000,
): PolicyInput {
  const namespace = "one"
  const metadataOutcome = kind === "untrusted" || kind === "negative" ? "negative" : "positive"
  const records: CausalRecord[] = [],
    links: CausalLinks[] = [],
    origins: PolicyOrigin[] = []
  const beliefs = Array.from({ length: count }, (_, i) => {
    const suffix = String(i).padStart(2, "0")
    const tag = domainTag(layout, i, suffix)
    const cause = prefix + "c" + suffix
    const effects = [prefix + "e" + suffix + "-0", prefix + "e" + suffix + "-1"]
    function endpoint(beliefId: string, ids: string[], effect: boolean) {
      const evidence = ids.map((id) => {
        const createdAt = effect ? at : 0
        const text =
          layout === "full" && i === 4
            ? "inspect 03' in domain [part"
            : layout === "long" || layout === "identical"
              ? "inspect"
              : "inspect " + suffix
        records.push({
          id,
          namespace,
          createdAt,
          content: effect ? "observed" : text,
          semanticType: "event",
          strength: effect && kind === "moderate" && id.endsWith("-1") ? 0 : 0.5,
          tags: [effect ? "outcome" : tag],
          ...(effect && kind !== "neutral" ? { metadataOutcome } : {}),
        })
        origins.push({
          id,
          namespace,
          sourceType: !effect && kind === "untrusted" ? "generated" : "recorded",
          confidence: 1,
        })
        if (effect)
          links.push({
            recordId: id,
            namespace,
            causedById: cause,
            connections: [],
            connectionTypes: [],
          })
        return { id, namespace, createdAt, confidence: 1, supportMass: 0, conflictMass: 0 }
      })
      return resolveBelief({
        group: { namespace, beliefId, at, evidence },
        contradictions: [],
        opposingIds: [],
        previous: null,
      })
    }
    return [endpoint("C" + suffix, [cause], false), endpoint("E" + suffix, effects, true)]
  }).flat()
  return { at, window: { namespace, records, links }, origins, beliefs, concepts: [] }
}

export function policyLedger(input: PolicyInput) {
  const ledger = new CausalHistory(input.window.namespace)
  ledger.discover(input.window, input.beliefs)
  return ledger
}
