import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { join } from "node:path"

const source = process.argv[2] ?? import.meta.dirname
const name = "@aura-memory/service-forma-spike"
const read = (file) => readFileSync(file, "utf8")
const stage = mkdtempSync(join(tmpdir(), "forma-consumer-"))
const dest = join(stage, "node_modules", name)
const options = {
  cwd: stage,
  encoding: "utf8",
  env: { ...process.env, NODE_PATH: "", NODE_OPTIONS: "" },
}

try {
  const pkg = JSON.parse(read(join(source, "package.json")))
  assert.equal(pkg.name, name)
  assert.equal(pkg.exports["."], "./dist/index.mjs")
  assert.deepEqual(
    Object.keys(pkg.exports).filter((key) => key !== "./package.json"),
    ["."],
  )
  assert.deepEqual(
    Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies, ...pkg.optionalDependencies }),
    ["effect"],
  )
  mkdirSync(dest, { recursive: true })
  for (const file of ["package.json", "dist"])
    cpSync(join(source, file), join(dest, file), { recursive: true })
  assert.deepEqual(readdirSync(dest).sort(), ["dist", "package.json"])
  for (const entry of readdirSync(join(dest, "dist"), { recursive: true, withFileTypes: true })) {
    assert(!entry.isSymbolicLink())
    if (entry.isFile() && /\.(mjs|d\.mts)$/.test(entry.name)) {
      assert.doesNotMatch(
        read(join(entry.parentPath, entry.name)),
        /@forma-language\/forma|forma:effect/,
      )
    }
  }
  const effect = realpathSync(join(source, "node_modules/effect"))
  assert.equal(JSON.parse(read(join(effect, "package.json"))).version, "4.2.1")
  symlinkSync(effect, join(stage, "node_modules/effect"), "junction")
  const requireFromDest = createRequire(join(dest, "dist/index.mjs"))
  assert.throws(() => requireFromDest.resolve("@forma-language/forma"), {
    code: "MODULE_NOT_FOUND",
  })
  assert.equal(requireFromDest.resolve("effect/package.json"), join(effect, "package.json"))
  console.log("Isolated package.json + dist with effect@4.2.1, no src or resolvable Forma")

  writeFileSync(
    join(stage, "runtime.mjs"),
    `
    import assert from "node:assert/strict"
    import { Effect, Schema } from "effect"
    import { RememberInput, Storage, StorageError, remember } from "${name}"
    const decode = Schema.decodeUnknownSync(RememberInput)
    assert.throws(() => decode({ id: 1 }))
    assert.throws(() => decode({ id: "m1", note: undefined }))
    const saved = []
    for (const input of [{ id: "m1" }, { id: "m2", note: "hello" }]) {
      const result = await Effect.runPromise(Effect.provideService(remember(decode(input)), Storage, {
        save(value) { saved.push(value); return Effect.succeed(value.id) }
      }))
      assert.equal(result, input.id)
    }
    assert.deepEqual(saved, [{ id: "m1" }, { id: "m2", note: "hello" }])
    const failure = new StorageError({ reason: "offline" })
    const program = Effect.provideService(remember(decode({ id: "m3" })), Storage, {
      save: () => Effect.fail(failure)
    })
    const error = await Effect.runPromise(Effect.flip(program))
    assert.equal(error, failure)
    assert.equal(error._tag, "StorageError")
    assert.equal(error.reason, "offline")
    console.log("ESM passed schema rejection, both optional shapes and StorageError propagation")
  `,
  )
  execFileSync(process.execPath, ["runtime.mjs"], { ...options, stdio: "inherit" })

  const tsc = join(source, "../../node_modules/typescript/bin/tsc")
  const version = execFileSync(process.execPath, [tsc, "--version"], options).trim()
  assert.equal(version, "Version 7.1.2")
  const flags = [
    tsc,
    "--noEmit",
    "--strict",
    "--module",
    "NodeNext",
    "--target",
    "ES2023",
    "--noUncheckedIndexedAccess",
    "--exactOptionalPropertyTypes",
    "--verbatimModuleSyntax",
    "--skipLibCheck",
    "false",
    "--pretty",
    "false",
  ]
  writeFileSync(
    join(stage, "types.mts"),
    `
    import { Effect, Schema } from "effect"
    import { MemoryId, type RememberInput, Storage, StorageError, remember } from "${name}"
    const id: MemoryId = Schema.decodeUnknownSync(MemoryId)("m1")
    const input: RememberInput = { id }
    const program: Effect.Effect<MemoryId, StorageError, Storage> = remember(input)
    const provided: Effect.Effect<MemoryId, StorageError> = Effect.provideService(program, Storage, {
      save: value => Effect.succeed(value.id)
    })
    const result: Promise<MemoryId> = Effect.runPromise(provided)
    const tag: "StorageError" = new StorageError({ reason: "offline" })._tag
    remember({ id, note: "hello" })
  `,
  )
  execFileSync(process.execPath, [...flags, "types.mts"], { ...options, stdio: "inherit" })
  console.log("TypeScript 7.1.2 strict NodeNext consumer passed")
  writeFileSync(
    join(stage, "invalid.mts"),
    `
    import type { Effect } from "effect"
    import { type MemoryId, type StorageError, remember } from "${name}"
    declare const id: MemoryId
    remember({ id: "raw" })
    remember({ id, note: undefined })
    const missing: Effect.Effect<MemoryId, StorageError> = remember({ id })
  `,
  )
  const invalid = spawnSync(process.execPath, [...flags, "invalid.mts"], options)
  if (invalid.error) throw invalid.error
  assert.equal(invalid.status, 2, invalid.stderr + invalid.stdout)
  const diagnostics = Array.from(
    invalid.stdout.matchAll(/^invalid\.mts\((\d+),\d+\): error (TS\d+)/gm),
    (m) => [m[1], m[2]],
  )
  assert.deepEqual(
    diagnostics,
    [
      ["5", "TS2322"],
      ["6", "TS2379"],
      ["7", "TS2375"],
    ],
    invalid.stdout,
  )
  console.log("Rejected raw ID (TS2322), explicit undefined (TS2379), missing Storage (TS2375)")
} finally {
  rmSync(stage, { recursive: true, force: true })
}
