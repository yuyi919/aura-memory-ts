// @aura-source src/trust.rs:L18-L103
import type { RecallProvenance } from "./expansion.ts"
import { ownField } from "./list-input.ts"
import type { WriteStamp } from "./generated/memory.ts"
import { isFutureTimestamp } from "./trust.ts"
import { formatTrustScore, parseTrustScore } from "./trust-decimal.ts"

export type TagTaxonomy = {
  readonly identityTags: ReadonlySet<string>
  readonly stableTags: ReadonlySet<string>
  readonly volatileTags: ReadonlySet<string>
  readonly nonIdentityTags: ReadonlySet<string>
  readonly consolidationSkipTags: ReadonlySet<string>
  readonly archiveProtectedTags: ReadonlySet<string>
  readonly sensitiveTags: ReadonlySet<string>
}

/** Trusted, instance-wide settings. Overrides replace each named tag set. */
export type WriteSettings = {
  readonly channel?: string
  readonly sourceTrust?: ReadonlyMap<string, number>
  readonly stableTags?: ReadonlySet<string>
  readonly volatileTags?: ReadonlySet<string>
}

function text(value: string) {
  if (typeof value !== "string" || /[\ud800-\udfff]/u.test(value))
    throw new RangeError("expected Unicode text in write settings")
  return value
}

function tagSet(values: ReadonlySet<string> | undefined, defaults: string[]) {
  if (values === undefined) return new Set(defaults)
  if (typeof values?.has !== "function" || typeof values[Symbol.iterator] !== "function")
    throw new RangeError("expected a tag set")
  const result = new Set<string>()
  for (const tag of values) result.add(text(tag))
  return result
}

export function makeTaxonomy(settings: Partial<TagTaxonomy> = {}): TagTaxonomy {
  return {
    identityTags: tagSet(ownField(settings, "identityTags"), ["user-profile", "identity"]),
    stableTags: tagSet(ownField(settings, "stableTags"), [
      "identity",
      "contact",
      "credential",
      "financial",
      "person",
    ]),
    volatileTags: tagSet(ownField(settings, "volatileTags"), [
      "cache",
      "scheduled-task",
      "todo-item",
      "web-search-cache",
    ]),
    nonIdentityTags: tagSet(ownField(settings, "nonIdentityTags"), [
      "session-summary",
      "cache",
      "outcome",
      "plan",
      "reflection",
      "research-finding",
      "web-search-cache",
      "proactive-session",
      "action-plan",
      "session-reflection",
      "scheduled-task",
      "consolidated-meta",
      "research-project",
      "autonomous-outcome",
      "autonomous-goal",
    ]),
    consolidationSkipTags: tagSet(ownField(settings, "consolidationSkipTags"), [
      "identity",
      "contact",
      "credential",
      "financial",
      "person",
      "user-profile",
      "session-summary",
      "scheduled-task",
      "health-metric",
      "extracted-fact",
      "todo-item",
    ]),
    archiveProtectedTags: tagSet(ownField(settings, "archiveProtectedTags"), [
      "identity",
      "contact",
      "person",
      "health-metric",
      "extracted-fact",
      "relationship",
    ]),
    sensitiveTags: tagSet(ownField(settings, "sensitiveTags"), [
      "financial",
      "credential",
      "wallet",
    ]),
  }
}

// @aura-source src/trust.rs:L131-L140
export function sourceTrustSnapshot(overrides?: ReadonlyMap<string, number>) {
  const scores = new Map([
    ["user-confirmed", 1],
    ["agent-interactive", Math.fround(0.7)],
    ["system", Math.fround(0.6)],
    ["agent", 0.5],
    ["agent-autonomous", Math.fround(0.4)],
    ["agent-worker", Math.fround(0.35)],
  ])
  if (overrides === undefined) return scores
  if (typeof overrides?.get !== "function" || typeof overrides[Symbol.iterator] !== "function")
    throw new RangeError("expected a source trust map")
  for (const [source, score] of overrides) {
    if (!Number.isFinite(score) || score < 0 || score > 1)
      throw new RangeError("invalid write trust")
    scores.set(text(source), Math.fround(score))
  }
  return scores
}

// @aura-source src/trust.rs:L188-L201
export function inferVolatility(tags: readonly string[], taxonomy: TagTaxonomy) {
  if (tags.some((tag) => taxonomy.stableTags.has(tag))) return "stable"
  if (tags.some((tag) => taxonomy.volatileTags.has(tag))) return "volatile"
  return "moderate"
}

// @aura-source src/trust.rs:L204-L224
export function formatWriteTime(millis: number) {
  // chrono's RFC 3339 output uses AutoSi precision and an explicit UTC offset.
  return new Date(millis).toISOString().replace(/(?:\.000)?Z$/u, "+00:00")
}

export function getProvenance(
  channel: string | undefined,
  trust: ReadonlyMap<string, number>,
  millis: number,
) {
  const source =
    channel === "telegram" || channel === "desktop" || channel === "voice"
      ? "user-" + channel
      : (channel ?? "agent")
  return {
    source,
    verified: source.startsWith("user-"),
    trustScore: trust.get(source) ?? 0.5,
    volatility: "moderate",
    timestamp: formatWriteTime(millis),
  }
}

// @aura-source src/trust.rs:L233-L246
// @aura-source src/aura.rs:L1712-L1717
export function sourceTypeForChannel(channel: string | undefined) {
  if (channel === undefined) return "recorded"
  const name = (channel.match(/\P{White_Space}(?:.*\P{White_Space})?/su)?.[0] ?? "").replace(
    /[A-Z]/gu,
    (c) => c.toLowerCase(),
  )
  if (["user", "telegram", "desktop", "voice", "system"].includes(name) || name.startsWith("user-"))
    return "recorded"
  return name === "agent" || name.startsWith("agent-") ? "inferred" : "retrieved"
}

// @aura-source src/trust.rs:L249-L290
// @aura-source src/ingress.rs:L34-L38
export function stampProvenance(
  input: ReadonlyMap<string, string>,
  tags: readonly string[],
  channel: string | undefined,
  taxonomy: TagTaxonomy,
  trust: ReadonlyMap<string, number>,
  millis: number,
) {
  const prov = getProvenance(channel, trust, millis)
  const metadata = new Map(input)
  function set(key: string, value: string) {
    const previous = metadata.get(key)
    if (previous !== undefined && previous !== value) metadata.set("claimed_" + key, previous)
    metadata.set(key, value)
  }
  const { source, verified } = prov
  const trustScoreText = formatTrustScore(prov.trustScore)
  set("source", source)
  set("verified", String(verified))
  set("trust_score", trustScoreText)
  const volatility = metadata.get("volatility") ?? inferVolatility(tags, taxonomy)
  const event = metadata.get("timestamp")
  const timestamp = event === undefined || isFutureTimestamp(event, millis) ? prov.timestamp : event
  metadata.set("volatility", volatility)
  metadata.set("timestamp", timestamp)
  return { metadata, source, verified, trustScoreText, volatility, timestamp }
}

// @aura-source src/record.rs:L143-L146
// @aura-source src/aura.rs:L1712-L1717
export function validateWriteEvidence(evidence: RecallProvenance) {
  const { sourceType, source, channel, trustScore, createdAt } = evidence
  if (
    sourceType !== undefined &&
    !["recorded", "retrieved", "inferred", "generated"].includes(sourceType)
  )
    throw new RangeError("invalid explicit source type")
  if (
    source !== undefined ||
    channel !== undefined ||
    trustScore !== undefined ||
    createdAt !== undefined
  )
    throw new RangeError("write settings own source, channel, trustScore and createdAt")
}

// @aura-source src/aura.rs:L1870-L1885
export function makeWriteStamper(settings: WriteSettings) {
  if (!settings || typeof settings !== "object" || Array.isArray(settings))
    throw new RangeError("invalid write settings")
  const { channel, sourceTrust } = settings
  if (channel !== undefined) text(channel)
  const taxonomy = makeTaxonomy(settings)
  const trust = sourceTrustSnapshot(sourceTrust)
  const inferred = sourceTypeForChannel(channel)
  return (tags: readonly string[], evidence: RecallProvenance, millis: number) => {
    const input = new Map<string, string>()
    if (evidence.timestamp !== undefined) input.set("timestamp", evidence.timestamp)
    const { source, verified, trustScoreText, timestamp, volatility } = stampProvenance(
      input,
      tags,
      channel,
      taxonomy,
      trust,
      millis,
    )
    const sourceType = evidence.sourceType ?? inferred
    const origin = { source, sourceType, timestamp, ...(channel === undefined ? {} : { channel }) }
    const stamp: WriteStamp = {
      ...origin,
      verified,
      trustScoreText,
      volatility,
    }
    const provenance: RecallProvenance = {
      ...evidence,
      ...origin,
      trustScore: parseTrustScore(trustScoreText),
    }
    return { stamp, provenance }
  }
}
