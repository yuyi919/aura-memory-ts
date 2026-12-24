// @aura-source src/credibility.rs:L7-L79
import type { ProvenanceKind } from "./generated/memory.ts"
import { lowercase } from "./lexical.ts"

const f32 = Math.fround
const defaults = /* @__PURE__ */ new Map<string, number>([
  ["pubmed.ncbi.nlm.nih.gov", 0.95],
  ["ncbi.nlm.nih.gov", 0.95],
  ["who.int", 0.95],
  ["cdc.gov", 0.95],
  ["mayoclinic.org", 0.9],
  ["clevelandclinic.org", 0.9],
  ["hopkinsmedicine.org", 0.9],
  ["medlineplus.gov", 0.9],
  ["sciencedirect.com", 0.85],
  ["nature.com", 0.9],
  ["bmj.com", 0.9],
  ["thelancet.com", 0.9],
  ["webmd.com", 0.7],
  ["healthline.com", 0.65],
  ["medicalnewstoday.com", 0.65],
  ["arxiv.org", 0.9],
  ["scholar.google.com", 0.85],
  ["wikipedia.org", 0.75],
  ["britannica.com", 0.85],
  ["bbc.com", 0.8],
  ["reuters.com", 0.85],
  ["apnews.com", 0.85],
  ["npr.org", 0.8],
  ["nytimes.com", 0.8],
  ["wsj.com", 0.8],
  ["economist.com", 0.85],
  ["bloomberg.com", 0.8],
  ["stackoverflow.com", 0.75],
  ["github.com", 0.7],
  ["docs.rs", 0.8],
  ["docs.python.org", 0.85],
  ["developer.mozilla.org", 0.85],
  ["rust-lang.org", 0.85],
  ["reddit.com", 0.4],
  ["quora.com", 0.35],
  ["twitter.com", 0.3],
  ["x.com", 0.3],
  ["facebook.com", 0.25],
  ["instagram.com", 0.25],
  ["tiktok.com", 0.2],
  ["youtube.com", 0.4],
  ["medium.com", 0.5],
  ["linkedin.com", 0.5],
])

// @aura-source src/credibility.rs:L82-L101
// Match the lexical split exactly. Never use this heuristic to validate an origin.
function requireText(value: string) {
  if (typeof value !== "string" || /[\ud800-\udfff]/u.test(value))
    throw new RangeError("expected Unicode text")
}

function hostKey(url: string) {
  const full = url.startsWith("http://") || url.startsWith("https://") ? url : "https://" + url
  const host = full.split("://", 2)[1]?.split("/", 1)[0] ?? ""
  return (
    lowercase(host)
      .replace(/^www\./u, "")
      .split(":", 1)[0] ?? ""
  )
}

function unit(value: number) {
  return value < 0 ? 0 : value > 1 ? 1 : value
}

// @aura-source src/credibility.rs:L104-L157
/** Local reputation estimates. This is neither URL validation nor a network lookup. */
export class SourceCredibility {
  readonly #overrides = new Map<string, number>()
  getScore(url: string): number {
    requireText(url)
    if (!url) return 0.5
    const domain = hostKey(url)
    const exact = this.#overrides.get(domain) ?? defaults.get(domain)
    if (exact !== undefined) return f32(exact)
    const parts = domain.split(".")
    // Parent fallback consults the built-in table only, using exactly two labels.
    if (parts.length > 2) return f32(defaults.get(parts.slice(-2).join(".")) ?? 0.5)
    return 0.5
  }

  setOverride(domain: string, score: number) {
    requireText(domain)
    if (!Number.isFinite(score)) throw new RangeError("expected finite domain score")
    this.#overrides.set(lowercase(domain), unit(f32(score)))
  }

  removeOverride(domain: string) {
    requireText(domain)
    this.#overrides.delete(lowercase(domain))
  }

  getOverrides(): ReadonlyMap<string, number> {
    return new Map(this.#overrides)
  }
}

// @aura-source src/credibility.rs:L182-L202
// @aura-source src/credibility.rs:L321-L339
export function multiplier(kind: ProvenanceKind) {
  if (kind === "lived_consequence") return f32(1.3)
  if (kind === "model_generated") return f32(0.7)
  return 1
}

export function effectiveCredibility(baseScore: number, kind: ProvenanceKind) {
  return unit(f32(f32(baseScore) * multiplier(kind)))
}

// @aura-source src/credibility.rs:L216-L278
const strong = /* @__PURE__ */ new Set([
  "capture_consequence",
  "cargo",
  "cycle_recorder",
  "exec",
  "fetch",
])
const model = /* @__PURE__ */ new Set(["llm", "model", "generated"])
// Rust's prefix is everything up to the first colon, including the whole entry if none.
const livedPrefix = /^\p{White_Space}*(?:tool|test|world|sdk)\p{White_Space}*(?::|$)/u
export function kindFromEntries(entries: readonly string[]): ProvenanceKind {
  let external = false
  for (const raw of entries) {
    const lower = raw.replace(/[A-Z]/gu, (letter) => letter.toLowerCase())
    const tokens = lower.match(/[^:/|\p{White_Space}]+/gu) ?? []
    if (livedPrefix.test(lower) || tokens.some((token) => strong.has(token)))
      return "lived_consequence"
    if (tokens.length && !tokens.some((token) => model.has(token))) external = true
  }
  return external ? "external_source" : "model_generated"
}

// @aura-source src/credibility.rs:L291-L319
// @aura-source src/consequence.rs:L22-L34
export function kindFromRecord(
  tags: readonly string[] | undefined,
  sourceType: string | undefined,
  cuProvenance: string | undefined,
): ProvenanceKind {
  if (tags?.some((tag) => tag === "consequence-support" || tag === "consequence-refute"))
    return "lived_consequence"
  // str::lines splits on LF or CRLF. Other whitespace separates tokens within a line.
  const entries = cuProvenance?.split("\n").filter((line) => /\P{White_Space}/u.test(line))
  if (entries?.length) return kindFromEntries(entries)
  return sourceType === "generated" || sourceType === "inferred"
    ? "model_generated"
    : "external_source"
}
