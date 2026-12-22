import { mkdir, readFile, writeFile } from "node:fs/promises"
import { generateEffectProgram } from "@forma-language/forma/mechanics"

const sourceId = "spec/remember.lisp"
const source = await readFile(sourceId, "utf8")
// The CLI validates module exports. The single-program emitter exports every
// declaration itself and rejects module syntax. Fail closed on interface drift.
const exportsForm = "(export MemoryId RememberInput StorageError Storage remember)"
const program = source.trimEnd()
if (!program.endsWith(exportsForm)) throw new Error("Unexpected remember module exports")
const result = generateEffectProgram(program.slice(0, -exportsForm.length), { sourceId })
if (!result.ok || !result.code) throw new Error(JSON.stringify(result.diagnostics))
const output = "src/generated/remember.ts"
if (process.argv.includes("--check")) {
  if ((await readFile(output, "utf8")).replaceAll("\r\n", "\n") !== result.code)
    throw new Error("Generated remember.ts is stale")
} else {
  await mkdir("src/generated", { recursive: true })
  await writeFile(output, result.code)
}
