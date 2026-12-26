import { existsSync, globSync, readFileSync } from "node:fs"
import { dirname, resolve, win32 } from "node:path"
import { expect, test } from "vite-plus/test"

const ROOT = resolve(import.meta.dirname, "..")
const CORE_DOC_FILES = [
  "AGENTS.md",
  "README.md",
  "CONTRIBUTING.md",
  "docs/ARCHITECTURE.md",
  "docs/REVIEW.md",
  "docs/TASKS.md",
  "packages/service-memory/README.md",
  "packages/infra-storage-node/README.md",
  "scripts/fixtures/README.md",
  "fixtures/evaluation/README.md",
  "docs/REWRITE_STANDARDS.md",
  ".agents/skills/README.md",
  ".agents/skills/backlog-workflow/SKILL.md",
]

function collectDocFiles(): string[] {
  const extra = globSync("docs/{adr,discussions,plans,references}/*.md", { cwd: ROOT })
  return [...new Set([...CORE_DOC_FILES, ...extra])]
}

test("multi-harness entry files forward cleanly to AGENTS.md", () => {
  for (const name of ["CLAUDE.md", "GEMINI.md"]) {
    const file = resolve(ROOT, name)
    expect(existsSync(file), `${name} should exist`).toBe(true)
    expect(readFileSync(file, "utf8").trim(), `${name} must stay a thin @AGENTS.md pointer`).toBe(
      "@AGENTS.md",
    )
  }
})

function relativeLink(raw: string): string | undefined {
  const target = decodeURIComponent(raw.split("#")[0] ?? "").trim()
  if (!target) return
  if (
    win32.isAbsolute(target) ||
    /^file:/i.test(target) ||
    /^https?:\/\/github\.com\/[^/]+\/aura-memory-ts\/(?:blob|tree)\/.+\/docs\/adr\//i.test(target)
  ) {
    throw new Error("Use a repository-relative link: " + raw)
  }
  if (!/^(https?:|mailto:)/i.test(target)) return target
}

test("local links stay portable even if the absolute path exists on this machine", () => {
  const adr = "docs/adr/0007-memory-slice-runtime.md"
  for (const target of [
    resolve(ROOT, adr),
    "file:///" + adr,
    "C:\\repo\\" + adr,
    "https://github.com/owner/aura-memory-ts/blob/main/" + adr,
  ]) {
    expect(() => relativeLink(target)).toThrow(/repository-relative/)
  }
  expect(relativeLink("../" + adr + "#section")).toBe("../" + adr)
})

function markdownLinks(text: string): string[] {
  // Inline destinations (optionally titled) and link reference definitions.
  const link = /(?:\[[^\]\n]*\]\(\s*|^ {0,3}\[[^\]\n]+\]:\s*)(?:<([^>\n]+)>|([^\s)]+))/gm
  return Array.from(text.matchAll(link), (match) => match[1] ?? match[2] ?? "")
}

test("titled links and reference definitions are checked for local paths too", () => {
  const file = resolve(ROOT, "docs/adr/0007-memory-slice-runtime.md")
  const text = `[ADR](<${file}> "title")\n[ADR][decision]\n[decision]: <${file}>`
  expect(markdownLinks(text)).toEqual([file, file])
  expect(markdownLinks('[ADR](docs/a.md "title")\n[decision]: docs/b.md')).toEqual([
    "docs/a.md",
    "docs/b.md",
  ])
  for (const link of markdownLinks(text))
    expect(() => relativeLink(link)).toThrow(/repository-relative/)
})

test("root and architecture docs contain no broken relative Markdown links", () => {
  for (const rel of collectDocFiles()) {
    const abs = resolve(ROOT, rel)
    for (const raw of markdownLinks(readFileSync(abs, "utf8"))) {
      const target = relativeLink(raw)
      if (!target) continue
      const resolved = resolve(dirname(abs), target)
      expect(existsSync(resolved), `${rel} has broken link -> ${raw}`).toBe(true)
    }
  }
})

test("pnpm run commands documented in AGENTS.md exist in root package.json", () => {
  const pkg = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8")) as {
    scripts?: Record<string, string>
  }
  const scripts = new Set(Object.keys(pkg.scripts ?? {}))
  const text = readFileSync(resolve(ROOT, "AGENTS.md"), "utf8")
  for (const match of text.matchAll(/pnpm run ([a-zA-Z0-9:_-]+)/g)) {
    const name = match[1]
    if (!name) throw new Error("Expected a script name")
    expect(scripts.has(name), `AGENTS.md references unknown script: pnpm run ${match[1]}`).toBe(
      true,
    )
  }
})

test("AGENTS.md stays lean and free of dynamic task/status clutter", () => {
  const text = readFileSync(resolve(ROOT, "AGENTS.md"), "utf8")
  const lines = text.split(/\r?\n/)
  expect(
    lines.length,
    "Keep AGENTS.md lean (<= 100 lines); move details to docs/ or skills",
  ).toBeLessThanOrEqual(100)
  const sections = text.split(/^<!--VITE PLUS (?:START|END)-->\r?$/m)
  expect(sections).toHaveLength(3)
  expect(text.match(/^<!--VITE PLUS (?:START|END)-->\r?$/gm)?.map((line) => line.trim())).toEqual([
    "<!--VITE PLUS START-->",
    "<!--VITE PLUS END-->",
  ])
  const [intro = "", managed = "", footer = ""] = sections
  expect(managed).toContain("# Using Vite+, the Unified Toolchain for the Web")
  expect(managed).toContain("## Review Checklist")
  expect(
    intro + "\n" + footer,
    "Keep dynamic task checklists out of the project-owned AGENTS.md content",
  ).not.toMatch(/^\s*[-+*] \[[ xX]\] /m)
})

test("Backlog CLI guidance stays pinned and initialized without external side effects", () => {
  const text = readFileSync(resolve(ROOT, "AGENTS.md"), "utf8")
  expect(text.match(/^<!-- BACKLOG.MD GUIDELINES (?:START|END) -->$/gm)).toEqual([
    "<!-- BACKLOG.MD GUIDELINES START -->",
    "<!-- BACKLOG.MD GUIDELINES END -->",
  ])
  const version = text.match(/<!-- backlog.md-instructions-version: ([^ ]+) -->/)?.[1]
  expect(version).toMatch(/^\d+\.\d+\.\d+$/)
  expect(text).toContain(`pnpm --silent dlx backlog.md@${version}`)
  const config = readFileSync(resolve(ROOT, "backlog/config.yml"), "utf8")
  for (const name of [
    "remote_operations",
    "auto_commit",
    "auto_open_browser",
    "bypass_git_hooks",
  ]) {
    expect(config).toMatch(new RegExp(`^${name}: false$`, "m"))
  }
  expect(config).toMatch(/^browser_hostname: "127\.0\.0\.1"$/m)
})
