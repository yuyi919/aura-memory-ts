import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { expect, test } from "vite-plus/test"

const script = resolve(import.meta.dirname, "../scripts/check-anchors.mjs")

function check(cwd: string) {
  return spawnSync(process.execPath, [script], { cwd, encoding: "utf8" })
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
