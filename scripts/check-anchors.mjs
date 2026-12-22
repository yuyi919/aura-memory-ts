import { existsSync, globSync, readFileSync } from "node:fs"
import { resolve } from "node:path"

const ANCHOR_RE = /^\/\/\s*@aura-source\s+[a-zA-Z0-9._/-]+:L\d+-L\d+\s*$/
const EXPORT_RE = /^export\s+(?:async\s+)?(?:function|class|const)\s+([A-Za-z0-9_]+)/

const targets = globSync("packages/{algorithm,service-algorithm}/src/**/*.ts")
  .filter((file) => !file.endsWith("/index.ts") && !file.includes("/generated/"))
  .sort()

if (targets.length === 0) {
  console.log("check-anchors: no algorithm source files yet (skipped)")
  process.exit(0)
}

const failures = []
for (const rel of targets) {
  const abs = resolve(rel)
  if (!existsSync(abs)) continue
  const lines = readFileSync(abs, "utf8").split(/\r?\n/)
  for (let i = 0; i < lines.length; i += 1) {
    const match = EXPORT_RE.exec(lines[i] ?? "")
    if (!match) continue
    let cursor = i - 1
    let found = false
    while (cursor >= 0) {
      const prev = (lines[cursor] ?? "").trim()
      if (prev === "") {
        cursor -= 1
        continue
      }
      if (ANCHOR_RE.test(prev)) {
        found = true
        break
      }
      if (prev.startsWith("//") || prev.startsWith("*") || prev.startsWith("/*")) {
        cursor -= 1
        continue
      }
      break
    }
    if (!found) {
      failures.push(`${rel}:${i + 1} export '${match[1]}' is missing a // @aura-source anchor`)
    }
  }
}

if (failures.length > 0) {
  console.error("Missing @aura-source anchors:\n" + failures.map((f) => `  - ${f}`).join("\n"))
  process.exit(1)
}

console.log(`check-anchors: verified ${targets.length} file(s)`)
