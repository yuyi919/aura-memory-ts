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
import { createRequire, isBuiltin } from "node:module"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { build } from "vite-plus"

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
  const memory = stageLibrary("service-memory", "client")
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
    import { createMemory } from ${memory}
    const client = createMemory()
    try {
      const request = { namespace: "lab", query: "aurora", at: 0, limit: 1 }
      await client.remember({ namespace: "lab", id: "m1", content: "aurora lights" })
      assert.equal((await client.recall(request))[0].record.id, "m1")
      assert.equal((await client.contextCapsule(request, 30)).entries[0].content, "aurora lights")
    } finally {
      await client.close()
    }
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
    import { createMemory, type MemoryRecord, type Capsule } from ${memory}
    const client = createMemory()
    const record: MemoryRecord = await client.remember({ id: "m1", namespace: "lab", content: "aurora lights" })
    const request = { namespace: record.namespace, query: "aurora", at: 0, limit: 1 }
    const capsule: Capsule = await client.contextCapsule(request, 30)
    // @ts-expect-error namespace is required
    await client.remember({ id: "m1", content: "not scoped" })
    // @ts-expect-error omitted fields cannot be set to undefined
    await client.remember({ ...record, validUntil: undefined })
    // @ts-expect-error the projection is read-only
    capsule.entries.push({ id: "m2", content: "changed", estimatedTokens: 18, truncated: false })
    await client.close()
  `,
  )
  execFileSync(process.execPath, [runtime], { cwd: stage, stdio: "inherit" })
  const flags = [
    "--noEmit",
    "--strict",
    "--module",
    "NodeNext",
    "--target",
    "ES2023",
    "--exactOptionalPropertyTypes",
    "--verbatimModuleSyntax",
    "--noUncheckedIndexedAccess",
    "--skipLibCheck",
    "false",
    types,
  ]
  for (const tsc of [
    createRequire(import.meta.url).resolve("ts-compiler/bin/tsc"),
    join(root, "node_modules/typescript/bin/tsc"),
  ]) {
    execFileSync(process.execPath, [tsc, ...flags], { cwd: stage, stdio: "inherit" })
  }
  cpSync(join(root, "packages/service-memory/demo.mjs"), join(stage, "demo.mjs"))
  writeFileSync(join(stage, "index.html"), '<script type="module" src="./demo.mjs"></script>')
  await build({
    root: stage,
    configFile: false,
    build: { target: "es2023", write: false },
    plugins: [
      {
        name: "reject-node-builtins",
        enforce: "pre",
        resolveId(id) {
          if (isBuiltin(id)) throw new Error("Node builtin in browser consumer: " + id)
        },
      },
    ],
  })
  console.log("Isolated ESM, declarations and browser build passed without workspace sources")
} finally {
  rmSync(stage, { recursive: true, force: true })
}
