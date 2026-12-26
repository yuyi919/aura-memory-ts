import { encodeUtf8 } from "@aura-memory/shared"
import { termPattern } from "./generated/lexical-unicode.ts"
import { compareUtf8, lowercase } from "./lexical.ts"

// @aura-source src/concept.rs:L1453-L1530
const stopwords = new Set(
  (
    "the and for are but not you all can had her was one our out has his how its may new now old " +
    "see way who did get let say she too use with this that have from they been will into when " +
    "what which their than each make like just over such take also some could them only other " +
    "very after most then more should would there about these where being does"
  ).split(" "),
)

// @aura-source src/concept.rs:L1667-L1764
const canonicalStopwords = new Set([
  ...stopwords,
  ..."much every always using during before between through while since both still need set via per least already".split(
    " ",
  ),
])

// @aura-source src/concept.rs:L1594-L1665
// Self-mappings such as "staging" prevent a canonical word from being stemmed.
const dictionary = new Map<string, string>()
for (const [canonical, forms] of Object.entries({
  deploy: "deploy deploys deployed deploying deployment deployments post-deploy",
  rollout: "rollout rollouts roll-out rolling",
  rollback: "rollback rollbacks",
  release: "release releases released releasing",
  canary: "canary canaries",
  staging: "staging staged stage",
  production: "production prod",
  bluegreen: "blue-green",
  downtime: "downtime",
  promote: "promote promotes promoted promoting promotion",
  validate: "validate validates validated validating validation",
  region: "region regions regional",
  environment: "environment environments env",
  smoke: "smoke",
  database: "database databases db postgresql postgres mysql",
  query: "query queries querying queried",
  index: "index indexes indices indexed indexing",
  schema: "schema schemas",
  migration: "migration migrations migrating migrate",
  backup: "backup backups backed",
  replica: "replica replicas replication replicate",
  connection: "connection connections connecting connect",
  pool: "pool pools pooling",
  table: "table tables",
  partition: "partition partitions partitioning partitioned",
  editor: "editor editors",
  theme: "theme themes themed",
  dark: "dark darker",
  mode: "mode modes",
  font: "font fonts",
  keybinding: "keybinding keybindings binding bindings",
  vim: "vim vi",
  extension: "extension extensions",
  test: "test tests testing tested",
  monitor: "monitor monitors monitoring monitored",
  config: "config configuration configurations configure configured configuring",
  review: "review reviews reviewing reviewed reviewer",
  approval: "approval approve approved approving",
  pipeline: "pipeline pipelines",
  security: "security secure secured securing",
  scan: "scan scans scanning scanned scanner",
  strategy: "strategy strategies",
  artifact: "artifact artifacts",
  version: "version versions versioned versioning",
  timeout: "timeout timeouts",
  credential: "credential credentials",
  error: "error errors",
  metric: "metric metrics",
  service: "service services",
  log: "log logs logging logged",
  performance: "performance perf",
  feature: "feature features",
  flag: "flag flags",
  container: "container containers",
  registry: "registry registries",
  health: "healthy health",
  automated: "automated automatic auto",
})) {
  for (const form of forms.split(" ")) dictionary.set(form, canonical)
}

// @aura-source src/concept.rs:L1534-L1592
// Length gates count bytes. Each stripped suffix is ASCII, so slice offsets coincide.
function stemWord(word: string, bytes: number): string {
  if (bytes <= 5) return word
  if (bytes >= 8 && word.endsWith("ations")) return word.slice(0, -6)
  if (bytes >= 7 && (word.endsWith("ation") || word.endsWith("ments"))) return word.slice(0, -5)
  if (bytes >= 8 && (word.endsWith("ment") || word.endsWith("ness"))) return word.slice(0, -4)
  // Both "ting" and "ing" remove just "ing".
  if (bytes >= 7 && word.endsWith("ing")) return word.slice(0, -3)
  if (word.endsWith("ied") || word.endsWith("ies")) return word.slice(0, -3) + "y"
  if (/(ed|ly|es|er)$/u.test(word)) return word.slice(0, -2)
  if (word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1)
  return word
}

// @aura-source src/concept.rs:L1321-L1328
// @aura-source src/concept.rs:L1770-L1774
// termPattern also accepts "_". Mask it only while finding the two outer boundaries.
function trimWord(word: string): string {
  let start: number | undefined
  let end = 0
  for (const match of word.replaceAll("_", " ").matchAll(termPattern)) {
    start ??= match.index
    end = match.index + match[0].length
  }
  return word.slice(start, end)
}

// @aura-source src/concept.rs:L1770-L1790
export function canonicalTokens(text: string): Set<string> {
  const tokens = new Set<string>()
  for (const raw of lowercase(text).match(/\P{White_Space}+/gu) ?? []) {
    const word = trimWord(raw)
    const bytes = encodeUtf8(word).length
    if (bytes < 3 || canonicalStopwords.has(word)) continue
    let token = dictionary.get(word)
    if (token === undefined) {
      const stem = stemWord(word, bytes)
      token = dictionary.get(stem) ?? stem
    }
    if (encodeUtf8(token).length >= 2) tokens.add(token)
  }
  return tokens
}

// @aura-source src/concept.rs:L27-L33
// @aura-source src/concept.rs:L1311-L1350
export function extractTerms(contents: readonly string[]): {
  coreTerms: string[]
  shellTerms: string[]
} {
  const counts = new Map<string, number>()
  for (const text of contents) {
    const seen = new Set<string>()
    for (const raw of lowercase(text).match(/\P{White_Space}+/gu) ?? []) {
      // Display terms apply the byte threshold before trimming and keep inflections.
      if (encodeUtf8(raw).length < 3) continue
      const word = trimWord(raw)
      if (word && !stopwords.has(word)) seen.add(word)
    }
    for (const word of seen) counts.set(word, (counts.get(word) ?? 0) + 1)
  }
  const coreTerms: string[] = []
  const shellTerms: string[] = []
  for (const [word, count] of counts) {
    const frequency = count / contents.length
    if (frequency >= 0.7) coreTerms.push(word)
    else if (frequency >= 0.2) shellTerms.push(word)
  }
  return { coreTerms: coreTerms.sort(compareUtf8), shellTerms: shellTerms.sort(compareUtf8) }
}

// @aura-source src/concept.rs:L1814-L1825
export function jaccard(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  let intersection = 0
  for (const token of a) if (b.has(token)) intersection++
  const union = a.size + b.size - intersection
  return union === 0 ? 0 : Math.fround(Math.fround(intersection) / Math.fround(union))
}
