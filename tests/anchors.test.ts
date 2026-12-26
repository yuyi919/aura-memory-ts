import { spawnSync } from "node:child_process"
import {
  copyFileSync,
  cpSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { expect, test } from "vite-plus/test"

const script = resolve(import.meta.dirname, "../scripts/check-anchors.mjs")

function check(cwd: string, ...args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { cwd, encoding: "utf8" })
}

test("the delivered memory sources have anchors in the pinned manifest", () => {
  const result = check(resolve(import.meta.dirname, ".."))
  expect(result.status, result.stderr).toBe(0)
  expect(result.stdout).toMatch(/verified [1-9]/)
})

test("the anchor check rejects an empty scan, missing markers and invalid Rust ranges", () => {
  const cwd = mkdtempSync(join(tmpdir(), "aura anchors "))
  try {
    expect(check(cwd).status).toBe(1)
    const root = join(cwd, "packages", "service-memory", "src")
    mkdirSync(root, { recursive: true })
    const file = join(root, "model.ts")
    const anchor = "// @aura-source src/levels.rs:L19-L29"
    const body = "export type Level = 1 | 2 | 3 | 4"
    writeFileSync(file, anchor + "\n" + body)
    expect(check(cwd).status).toBe(0)
    for (const comment of [
      "",
      "// @aura-source src/missing.rs:L1-L2",
      "// @aura-source src/levels.rs:L29-L19",
      "// @aura-source src/levels.rs:L0-L19",
      "// @aura-source src/levels.rs:L19-L9999",
      anchor + "\n// @aura-source malformed",
    ]) {
      writeFileSync(file, comment + "\n" + body)
      const result = check(cwd)
      expect(result.status, comment).toBe(1)
      expect(result.stderr).toContain("model.ts")
    }
  } finally {
    rmSync(cwd, { force: true, recursive: true })
  }
})

test("the port snapshot groups the 58 retained files by their first phase", () => {
  const result = check(resolve(import.meta.dirname, ".."), "--status", "--files")
  expect(result.status, result.stderr).toBe(0)
  expect(result.stdout).toContain("58 个文件（44 PORT + 14 SELECTIVE）")
  const rows = result.stdout.split("\n").filter((line) => line.startsWith("| Phase"))
  const sizes = [12, 12, 8, 15, 11]
  expect(rows).toHaveLength(sizes.length)
  for (const [index, row] of rows.entries()) {
    const cells = row.split("|").map((cell) => cell.trim())
    expect(cells[1]).toBe("Phase " + (index + 1))
    expect(Number(cells[2]) + Number(cells[3]) + Number(cells[4])).toBe(sizes[index])
  }
  const names = Array.from(result.stdout.matchAll(/^- `(src\/[^`]+\.rs)`/gm), (match) => match[1])
  expect(names).toHaveLength(58)
  expect(new Set(names).size).toBe(58)
  expect(names).not.toContain("src/acl.rs")
  expect(result.stdout).toMatch(/^- `src\/record\.rs` .+Phase 3/m)
  expect(result.stdout).toMatch(/^- `src\/recall\.rs` .+Phase 4/m)
})

test("anchors are partial until a full TS port is attested by a matching Rust regression", () => {
  const cwd = mkdtempSync(join(tmpdir(), "aura status "))
  const root = resolve(import.meta.dirname, "..")
  const local = join(cwd, "scripts", "check-anchors.mjs")
  mkdirSync(join(cwd, "scripts"))
  copyFileSync(script, local)
  cpSync(join(root, "backlog/docs/plans"), join(cwd, "backlog/docs/plans"), { recursive: true })
  cpSync(join(root, "fixtures/golden"), join(cwd, "fixtures/golden"), {
    recursive: true,
  })
  const run = () =>
    spawnSync(process.execPath, [local, "--status", "--files"], { cwd, encoding: "utf8" })
  try {
    const src = join(cwd, "packages/service-memory/src")
    mkdirSync(src, { recursive: true })
    mkdirSync(join(cwd, "tests"))
    writeFileSync(join(src, "search.ts"), "// @aura-source src/lexical.rs:L122-L232")
    const suite = join(cwd, "tests", "search.test.ts")
    const claim = "// @aura-aligned src/lexical.rs\n"
    const golden =
      'import sample from "../fixtures/golden/phase-1/lexical.json" with { type: "json" }'
    writeFileSync(suite, golden)
    const initial = run()
    expect(initial.status, initial.stderr).toBe(0)
    expect(initial.stdout).toContain("`src/lexical.rs` · PORT · partial/temp")
    expect(initial.stdout).toContain("`src/record.rs` · PORT · todo")
    writeFileSync(suite, "/*\n" + claim + golden + "\n*/")
    expect(run().stdout).toContain("`src/lexical.rs` · PORT · partial/temp")
    writeFileSync(suite, claim + golden)
    expect(run().stdout).toContain("`src/lexical.rs` · PORT · aligned")
    for (const bad of [
      claim,
      claim + golden.replace("lexical.json", "memory.json"),
      claim.replace("lexical", "record") + golden,
    ]) {
      writeFileSync(suite, bad)
      expect(run().status).toBe(1)
    }
    writeFileSync(suite, claim + golden)
    const file = join(cwd, "fixtures/golden/phase-1/lexical.json")
    const original = readFileSync(file, "utf8")
    writeFileSync(file, JSON.stringify({ ...JSON.parse(original), cases: [] }))
    expect(run().status).toBe(1)
    writeFileSync(file, original)
    const quality = join(cwd, "fixtures/golden/phase-2/lexical-quality.json")
    const data = readFileSync(quality, "utf8")
    writeFileSync(quality, JSON.stringify({ ...JSON.parse(data), upstreamCommit: "unknown" }))
    expect(run().stderr).toContain("lexical-quality.json")
    writeFileSync(quality, data)
    const [doc] = globSync("backlog/docs/plans/doc-1 - *.md", { cwd })
    if (!doc) throw new Error("missing manifest")
    const manifest = join(cwd, doc)
    const text = readFileSync(manifest, "utf8")
    for (const bad of [
      text.replace("**PORT**", "**OTHER**"),
      text.replaceAll("src/record.rs", "src/recall.rs"),
      text.replace("**PORT** | Phase", "**PORT** | Missing"),
      text.replace("Phase 1 (TASK-2.1) + Phase 3", "Phase 6 (TASK-2.1) + Phase 3"),
      text.replace("Phase 2 (TASK-3.4) + Phase 4", "Phase 2 (TASK-3.4) + Phase 7"),
    ]) {
      writeFileSync(manifest, bad)
      expect(run().status).toBe(1)
    }
  } finally {
    rmSync(cwd, { force: true, recursive: true })
  }
})

test("the fixture inventory rejects unregistered evidence, invalid secondary anchors and empty cases", () => {
  const cwd = mkdtempSync(join(tmpdir(), "aura fixtures "))
  try {
    const root = resolve(import.meta.dirname, "..")
    const local = join(cwd, "scripts", "check-anchors.mjs")
    mkdirSync(join(cwd, "scripts"))
    copyFileSync(script, local)
    for (const path of ["backlog/docs/plans", "fixtures/golden"]) {
      cpSync(join(root, path), join(cwd, path), { recursive: true })
    }
    const src = join(cwd, "packages/service-memory/src")
    mkdirSync(src, { recursive: true })
    writeFileSync(join(src, "graph.ts"), "// @aura-source src/graph.rs:L228-L405")
    const run = () => spawnSync(process.execPath, [local], { cwd, encoding: "utf8" })
    expect(run().status).toBe(0)

    const path = join(cwd, "fixtures/golden/phase-2/graph-mutations.json")
    const text = readFileSync(path, "utf8")
    const invalid = [
      { storeAnchor: "src/cognitive_store.rs:L393-L9999" },
      { storeAnchor: undefined },
      { sourceAnchor: "src/graph.rs:L0-L405" },
      { cases: [] },
      { cases: [{ input: {} }] },
      { schemaVersion: 0 },
    ]
    for (const change of invalid) {
      writeFileSync(path, JSON.stringify({ ...JSON.parse(text), ...change }))
      const bad = run()
      expect(bad.status, JSON.stringify(change)).toBe(1)
      expect(bad.stderr).toContain("graph-mutations.json")
    }
    writeFileSync(path, text)
    const surprise = join(cwd, "fixtures/golden/phase-2/unchecked.json")
    copyFileSync(path, surprise)
    const extra = run()
    expect(extra.status).toBe(1)
    expect(extra.stderr).toContain("unchecked.json")
  } finally {
    rmSync(cwd, { force: true, recursive: true })
  }
})

test("the explicit upstream audit cannot silently fall back to the offline manifest", () => {
  const cwd = resolve(import.meta.dirname, "..")
  const empty = mkdtempSync(join(tmpdir(), "aura no upstream "))
  try {
    for (const args of [
      ["--upstream"],
      ["--upstream", empty],
      ["--upstream=" + empty],
      ["--upstream="],
    ]) {
      const result = check(cwd, ...args)
      expect(result.status).toBe(1)
      expect(result.stderr).toContain("upstream")
    }
  } finally {
    rmSync(empty, { force: true, recursive: true })
  }
})
