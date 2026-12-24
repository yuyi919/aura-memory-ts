import { mkdir, readFile, writeFile } from "node:fs/promises"
import { generateEffectProgram } from "@forma-language/forma/mechanics"

const sourceId = "spec/memory.lisp"
// The CLI validates the whole module. The single-program emitter rejects export forms.
const program = (await readFile(sourceId, "utf8")).trimEnd()
const exportsForm =
  "(export MemoryRecord RecallQuery Hit CapsuleEntry Capsule StorageError AlgorithmError MemoryActivity EmbedKind EmbeddingError AuraLLM AuraWriter AuraLexical AuraTimeline AuraAlgorithm remember recall recallAsOf recallAt memoryActivity contextCapsule)"
if (!program.endsWith(exportsForm)) throw new Error("Unexpected memory module exports")
const result = generateEffectProgram(program.slice(0, -exportsForm.length), { sourceId })
if (!result.ok || !result.code) throw new Error(JSON.stringify(result.diagnostics))

const output = "src/generated/memory.ts"
if (process.argv.includes("--check")) {
  if ((await readFile(output, "utf8")).replaceAll("\r\n", "\n") !== result.code)
    throw new Error("Generated memory.ts is stale. Run pnpm run generate in service-memory.")
} else {
  await mkdir("src/generated", { recursive: true })
  await writeFile(output, result.code)
}
