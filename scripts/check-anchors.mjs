import { execFileSync } from "node:child_process"
import { globSync, readFileSync } from "node:fs"
import { dirname, relative, resolve } from "node:path"
import { parseArgs } from "node:util"

const commit = "739081e6d9c5ed3b1411f97ac27ea663be36e29f"
const root = resolve(import.meta.dirname, "..")
const manifests = globSync("backlog/docs/plans/doc-1 - *.md", { cwd: root })
if (manifests.length !== 1) throw new Error("Expected exactly one doc-1 manifest")
const [manifest] = manifests
const sources = new Map()
const doc = readFileSync(resolve(root, manifest), "utf8")
for (const line of doc.split(/\r?\n/)) {
  const match =
    /^\| \[`(src\/[\w./-]+\.rs)`\]\(([^)]+)\) \| (\d+) \| \*\*(\w+)\*\* \| ([^|]+) \|/.exec(line)
  if (!match) continue
  const [, file, url, length, kind, schedule] = match
  if (url !== "https://github.com/teolex2020/aura-memory/blob/" + commit + "/" + file) {
    throw new Error("Unexpected source URL for " + file)
  }
  const phases =
    kind === "DROP"
      ? []
      : schedule.split(" + ").map((part) => /^(Phase [1-5]) \(TASK-\d+\.\d+\)$/.exec(part)?.[1])
  if (sources.has(file) || phases.includes(undefined) || new Set(phases).size !== phases.length) {
    throw new Error("Duplicate source or invalid phase in doc-1: " + file)
  }
  sources.set(file, { file, length: Number(length), kind, phases, status: "todo" })
}

const all = [...sources.values()]
const count = (kind) => all.filter((source) => source.kind === kind).length
const ports = count("PORT")
const selective = count("SELECTIVE")
if (all.length !== 89 || ports !== 44 || selective !== 14 || count("DROP") !== 31) {
  throw new Error("Unexpected doc-1 inventory for " + commit)
}
const retained = all.filter((source) => source.kind !== "DROP")

// Opt in to checking the pinned Git objects. Working-tree edits and replacement
// refs must not silently turn the local checkout into a different oracle.
function auditUpstream(path) {
  if (!path || path.startsWith("--")) throw new Error("Expected --upstream <path>")
  // Repository-local Git settings inherited from hooks can override -C.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name)),
  )
  const git = (...args) =>
    execFileSync("git", ["--no-replace-objects", "-C", resolve(path), ...args], {
      encoding: "utf8",
      maxBuffer: 8 * 1024 * 1024,
      env: { ...env, GIT_NO_LAZY_FETCH: "1", GIT_ALLOW_PROTOCOL: "" },
    })
  const files = git("ls-tree", "-r", "--name-only", commit, "--", "src/")
    .split(/\r?\n/)
    .filter((name) => name.endsWith(".rs"))
  if (files.length !== all.length || files.some((name) => !sources.has(name))) {
    throw new Error("Rust inventory differs from doc-1")
  }
  const lines = new Map()
  for (const file of files) {
    const rows = git("cat-file", "blob", commit + ":" + file)
      .replace(/\r?\n$/u, "")
      .split(/\r?\n/)
    if (rows.length !== sources.get(file).length) throw new Error("Length mismatch for " + file)
    lines.set(file, rows)
  }
  const checked = new Set()
  const covered = new Set()
  const entries = /^- `(src\/[\w./-]+\.rs):L([1-9]\d*)` — `([^`]+)`/gm
  for (const [, file, number, decl] of doc.matchAll(entries)) {
    const ref = file + ":L" + number
    if (
      checked.has(ref) ||
      sources.get(file)?.kind === "DROP" ||
      !lines.get(file)?.[Number(number) - 1]?.includes(decl)
    ) {
      throw new Error("Invalid symbol start " + ref + " " + decl)
    }
    checked.add(ref)
    covered.add(file)
  }
  if (checked.size !== 803 || covered.size !== retained.length)
    throw new Error("Missing doc-1 symbol starts")
  console.log("upstream", commit, files.length, "files,", checked.size, "symbol starts")
}

const { values } = parseArgs({
  options: {
    status: { type: "boolean" },
    files: { type: "boolean" },
    upstream: { type: "string", multiple: true },
  },
})
if (values.upstream) {
  try {
    if (values.upstream.length !== 1) throw new Error("Expected one --upstream <path>")
    auditUpstream(values.upstream[0])
  } catch (error) {
    console.error("upstream audit failed:", error.message)
    process.exit(1)
  }
}

function sourceOf(anchor) {
  const match = /^(src\/[\w./-]+\.rs):L([1-9]\d*)-L([1-9]\d*)$/.exec(anchor)
  if (!match) return
  const source = sources.get(match[1])
  if (Number(match[2]) <= Number(match[3]) && Number(match[3]) <= source?.length) return source
}

const failures = []
const inventory = [
  "phase-1/memory.json",
  "phase-1/lexical.json",
  "phase-2/lexical-quality.json",
  "phase-2/lexical-scope.json",
  "phase-2/canonical.json",
  "phase-2/synonym.json",
  "phase-2/ngram.json",
  "phase-2/ngram-pairs.json",
  "phase-2/sdr.json",
  "phase-2/multisignal.json",
  "phase-2/tags.json",
  "phase-2/fusion.json",
  "phase-2/walk.json",
  "phase-2/relation.json",
  "phase-2/relation-graph.json",
  "phase-2/relation-shapes.json",
  "phase-2/relation-recall.json",
  "phase-2/expansion.json",
  "phase-2/trust.json",
  "phase-2/trust-decimal.json",
  "phase-2/stamp.json",
  "phase-2/stamp-page.json",
  "phase-2/guard.json",
  "phase-2/trust-pipeline.json",
  "phase-2/temporal.json",
  "phase-2/temporal-clock.json",
  "phase-2/activation.json",
  "phase-2/graph-mutations.json",
  "phase-2/associative.json",
  "phase-2/associative-page.json",
  "phase-2/session.json",
  "phase-2/session-page.json",
  "phase-2/session-clock.json",
  "phase-2/session-expiry.json",
  "phase-2/credibility.json",
  "phase-2/credibility-page.json",
  "phase-2/embedding.json",
  "phase-2/embedding-hook.json",
  "phase-2/tag-ingress.json",
  "phase-3/levels.json",
  "phase-3/dynamics.json",
  "phase-3/maintenance-decay.json",
  "phase-3/feedback.json",
  "phase-3/consolidation.json",
  "phase-3/upstream-issues.json",
  "phase-3/salience.json",
  "phase-3/certainty.json",
  "phase-3/experience.json",
  "phase-3/hypothesis.json",
  "phase-3/gates.json",
  "phase-3/resolution.json",
  "phase-3/inspection.json",
  "phase-3/verdict.json",
  "phase-3/retention.json",
  "phase-4/concept.json",
  "phase-4/concept-terms.json",
  "phase-4/concept-issues.json",
  "phase-4/concept-surface.json",
  "phase-4/concept-window.json",
  "phase-4/semantic-temporal.json",
  "phase-4/semantic-recency.json",
  "phase-4/semantic-synonym.json",
  "phase-4/semantic-duplicates.json",
  "phase-4/semantic-hierarchy.json",
  "phase-4/semantic-paths.json",
  "phase-4/semantic-query.json",
  "phase-4/topology-id.json",
  "phase-4/neighbor-mass.json",
  "phase-4/topology-graph.json",
  "phase-4/topology-order.json",
  "phase-1/outcome.json",
  "phase-4/causal-evidence.json",
  "phase-4/causal-score.json",
  "phase-4/causal-order.json",
  "phase-4/causal-edges.json",
  "phase-4/causal-window.json",
  "phase-4/causal-discovery.json",
  "phase-4/causal-identity.json",
  "phase-4/causal-history.json",
  "phase-4/causal-gap.json",
  "phase-4/causal-renewal.json",
  "phase-4/policy-evidence.json",
  "phase-4/policy-gates.json",
  "phase-4/policy-hints.json",
  "phase-4/policy-ambiguity.json",
  "phase-4/policy-surface.json",
  "phase-4/policy-presentation.json",
  "phase-4/policy-rebuild.json",
  "phase-4/policy-retraction.json",
  "phase-4/insight-health.json",
  "phase-4/insight-relationships.json",
  "phase-4/insight-relationship-issues.json",
  "phase-4/insight-cross.json",
  "phase-4/insight-cross-issues.json",
  "phase-4/insight-gap-overflow.json",
  "phase-4/maintenance-history.json",
  "phase-4/maintenance-schedule.json",
  "phase-4/maintenance-reflection.json",
  "phase-4/epistemic-signals.json",
  "phase-4/epistemic-batches.json",
  "phase-4/maintenance-lifecycle.json",
  "phase-4/maintenance-archival.json",
  "phase-4/maintenance-connections.json",
  "phase-4/claim-groups.json",
  "phase-4/claim-diagnostics.json",
  "phase-4/layer-feedback.json",
  "phase-4/feedback-order.json",
  "phase-4/belief-round.json",
  "phase-4/belief-version.json",
  "phase-4/winner-concepts.json",
  "phase-4/winner-issues.json",
  "phase-4/policy-verdicts.json",
  "phase-4/policy-verdict-issues.json",
  "phase-4/discovery-round.json",
  "phase-4/discovery-volatility.json",
  "phase-4/post-discovery.json",
  "phase-4/post-discovery-issues.json",
  "phase-4/maintenance-cycle.json",
  "phase-4/maintenance-cycle-issues.json",
  "phase-4/cortex.json",
  "phase-4/cortex-issues.json",
  "phase-4/semantic-learning.json",
  "phase-4/semantic-learning-issues.json",
  "phase-4/learned-map.json",
  "phase-4/learned-map-issues.json",
  "phase-4/learning-gaps.json",
  "phase-4/learning-gap-issues.json",
  "phase-4/learning-gap-idf.json",
  "phase-4/learning-cycle.json",
  "phase-4/learning-cycle-issues.json",
  "phase-4/belief-rerank.json",
  "phase-4/bounded-order.json",
  "phase-4/rerank-issues.json",
  "phase-4/rerank-signals.json",
  "phase-4/recall-stack.json",
  "phase-4/admission-verdicts.json",
  "phase-4/maintenance-pairs.json",
  "phase-4/claim-pressure.json",
  "phase-4/archival-pressure.json",
  "phase-4/policy-batch.json",
]
const goldenRoot = resolve(root, "fixtures/golden")
for (const path of globSync("**/*.json", { cwd: goldenRoot })) {
  const name = path.replaceAll("\\", "/")
  if (!inventory.includes(name)) failures.push(name + ": unregistered Rust evidence")
}
for (const name of inventory) {
  const fixture = JSON.parse(readFileSync(resolve(root, "fixtures/golden", name), "utf8"))
  const anchors = [fixture.sourceAnchor]
  if (name === "phase-1/memory.json") anchors.push(fixture.ranking?.sourceAnchor)
  if (name === "phase-1/lexical.json") anchors.push(fixture.tieAnchor)
  if (name === "phase-2/session-clock.json") anchors.push(fixture.clockAnchor)
  if (name === "phase-2/activation.json") anchors.push(fixture.recordAnchor)
  if (name === "phase-2/sdr.json") anchors.push(fixture.indexAnchor)
  if (name === "phase-2/graph-mutations.json") anchors.push(fixture.storeAnchor)
  if (
    fixture.schemaVersion !== 1 ||
    !Array.isArray(fixture.cases) ||
    !fixture.cases.length ||
    !fixture.cases.every((item) => item?.input !== undefined && item?.expected !== undefined)
  ) {
    failures.push(name + ": missing or invalid Rust cases")
  }
  if (fixture.upstreamCommit !== commit || anchors.some((anchor) => !sourceOf(anchor))) {
    failures.push(name + ": invalid upstream commit or source anchor")
  }
}
const targets = globSync("packages/{algorithm,service-algorithm,service-memory}/src/**/*.{ts,mts}")
  .map((file) => file.replaceAll("\\", "/"))
  .filter((file) => !/\/index\.m?ts$/.test(file) && !file.includes("/generated/"))
  .sort()
if (targets.length === 0) failures.push("no handwritten source files found")
for (const file of targets) {
  let found = false
  const lines = readFileSync(file, "utf8").split(/\r?\n/)
  for (const [i, line] of lines.entries()) {
    if (!line.includes("@aura-source")) continue
    const range = /^\s*\/\/\s*@aura-source\s+(\S+)\s*$/.exec(line)?.[1]
    const source = sourceOf(range)
    if (source) source.status = "partial/temp"
    else failures.push(file + ":" + (i + 1) + " invalid @aura-source")
    found = true
  }
  if (!found) failures.push(file + ": missing @aura-source")
}

// Only an explicit full-port declaration above a matching Golden import can promote a file.
// The test suite checks equality. This offline report only validates the evidence trail.
for (const file of globSync("{packages/*/tests,tests}/**/*.test.ts")) {
  // A header cannot occur inside a commented-out block or a test string.
  const [line, statement] = readFileSync(file, "utf8").trimStart().split(/\r?\n/, 2)
  if (!/^\/\/\s*@aura-aligned\b/.test(line)) continue
  const name = /^\s*\/\/\s*@aura-aligned\s+(\S+)\s*$/.exec(line)?.[1]
  const source = sources.get(name)
  const path = /^\s*import\s+\w+\s+from\s+["'](.+\.json)["']/.exec(statement)?.[1]
  const fixture = path && relative(root, resolve(dirname(file), path)).replaceAll("\\", "/")
  if (
    !source ||
    source.kind === "DROP" ||
    source.status === "todo" ||
    !fixture ||
    !/^fixtures\/golden\/phase-\d+\/[\w-]+\.json$/.test(fixture)
  ) {
    failures.push(file + ": invalid @aura-aligned or missing Golden import")
    continue
  }
  const data = JSON.parse(readFileSync(resolve(root, fixture), "utf8"))
  if (
    data.schemaVersion !== 1 ||
    data.upstreamCommit !== commit ||
    sourceOf(data.sourceAnchor) !== source ||
    !Array.isArray(data.cases) ||
    !data.cases.length ||
    !data.cases.every((item) => item?.input !== undefined && item?.expected !== undefined)
  ) {
    failures.push(fixture + ": missing or mismatched Rust evidence for " + name)
  } else source.status = "aligned"
}

if (failures.length) {
  console.error(failures.join("\n"))
  process.exit(1)
}

function printStatus() {
  console.log(
    `### 移植进度 · ${retained.length} 个文件（${ports} PORT + ${selective} SELECTIVE）\n`,
  )
  console.log("| 阶段 | aligned | partial/temp | todo | 已有实现或替代 |")
  console.log("| --- | ---: | ---: | ---: | --- |")
  const groups = Map.groupBy(retained, (source) => source.phases[0])
  const phases = [...groups.keys()].sort((a, b) => a.localeCompare(b))
  for (const phase of [...phases, "合计"]) {
    const rows = groups.get(phase) ?? retained
    const counts = ["aligned", "partial/temp", "todo"].map(
      (status) => rows.filter((s) => s.status === status).length,
    )
    const active = rows.filter((s) => s.status !== "todo").map((s) => "`" + s.file.slice(4) + "`")
    const names = phase === "合计" ? "" : active.join("、")
    console.log("| " + [phase, ...counts, names || "—"].join(" | ") + " |")
  }
  console.log(
    "\n按 doc-1 首个 Phase 归组，跨阶段文件只计一次。aligned 仅计完整对齐且有 Rust 样本的文件。",
  )
  if (!values.files) return
  for (const phase of phases) {
    console.log(`\n#### ${phase}\n`)
    for (const row of groups.get(phase)) {
      const later = row.phases.slice(1).join("、")
      console.log(
        `- \`${row.file}\` · ${row.kind} · ${row.status}${later ? " · 另含 " + later : ""}`,
      )
    }
  }
}

if (values.status) printStatus()
else
  console.log(`check-anchors: verified ${targets.length} file(s) against ${sources.size} sources`)
