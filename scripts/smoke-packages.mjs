import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import {
  realpathSync,
  symlinkSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("../", import.meta.url))
const stage = mkdtempSync(join(tmpdir(), "workspace library consumer-"))
// The isolated consumer gets only the generated manifest and dist, no workspace symlinks or src.
function stageLibrary(folder, internalModule) {
  const source = join(root, "packages", folder)
  const pkg = JSON.parse(readFileSync(join(source, "package.json"), "utf8"))
  assert.equal(pkg.exports["."], "./dist/index.mjs")
  assert.ok(!Object.hasOwn(pkg.exports, `./${internalModule}`))
  const dest = join(stage, "node_modules", pkg.name)
  mkdirSync(dest, { recursive: true })
  cpSync(join(source, "package.json"), join(dest, "package.json"))
  cpSync(join(source, "dist"), join(dest, "dist"), { recursive: true })
  assert.match(
    readFileSync(join(dest, "dist", "index.mjs"), "utf8"),
    new RegExp(`\\./${internalModule}\\.mjs`),
  )
  // Resolve declared third-party packages without linking workspace source.
  for (const name of Object.keys(pkg.dependencies ?? {})) {
    const link = join(dest, "node_modules", name)
    mkdirSync(dirname(link), { recursive: true })
    symlinkSync(realpathSync(join(source, "node_modules", name)), link, "junction")
  }
  return JSON.stringify(pkg.name)
}

try {
  const contract = stageLibrary("contract", "todo")
  const shared = stageLibrary("shared", "label")
  const runtime = join(stage, "consumer.mjs")
  const types = join(stage, "consumer.mts")
  writeFileSync(
    runtime,
    `
    import assert from "node:assert/strict"
    import { contract } from ${contract}
    import { normalizeLabel } from ${shared}
    assert.equal(normalizeLabel("  Ada  "), "Ada")
    assert.ok(contract.create && contract.list)
  `,
  )
  writeFileSync(
    types,
    `
    import { type Todo } from ${contract}
    import { normalizeLabel } from ${shared}
    const response: Todo = { id:"1", title:"Hello", completed:false }
    // @ts-expect-error completion must be boolean
    const invalid: Todo = {...response, completed:1}
    const normalized: string = normalizeLabel(response.title)
    // @ts-expect-error the declaration must describe a string result
    const wrong: number = normalizeLabel(normalized)
  `,
  )
  execFileSync(process.execPath, [runtime], { cwd: stage, stdio: "inherit" })
  const tsc = createRequire(import.meta.url).resolve("ts-compiler/bin/tsc")
  execFileSync(
    process.execPath,
    [tsc, "--noEmit", "--strict", "--module", "NodeNext", "--target", "ES2023", types],
    { cwd: stage, stdio: "inherit" },
  )
  console.log("Generated public exports, split ESM modules and declarations work without src")
} finally {
  rmSync(stage, { recursive: true, force: true })
}
