import { globSync, readFileSync } from "node:fs"
import { resolve } from "node:path"

const commit = "739081e6d9c5ed3b1411f97ac27ea663be36e29f"
const root = resolve(import.meta.dirname, "..")
const [manifest] = globSync("backlog/docs/plans/doc-1 - *.md", { cwd: root })
const lengths = new Map()
for (const line of readFileSync(resolve(root, manifest), "utf8").split(/\r?\n/)) {
  const match = /^\| \[`(src\/[\w./-]+\.rs)`\]\(([^)]+)\) \| (\d+) \|/.exec(line)
  if (!match) continue
  const [, file, url, length] = match
  if (url !== "https://github.com/teolex2020/aura-memory/blob/" + commit + "/" + file) {
    throw new Error("Unexpected source URL for " + file)
  }
  lengths.set(file, Number(length))
}

function validRange(anchor) {
  const match = /^(src\/[\w./-]+\.rs):L([1-9]\d*)-L([1-9]\d*)$/.exec(anchor)
  return match && Number(match[2]) <= Number(match[3]) && Number(match[3]) <= lengths.get(match[1])
}

const failures = []
function golden(name) {
  return JSON.parse(readFileSync(resolve(root, "fixtures/golden/phase-1", name), "utf8"))
}

const memory = golden("memory.json")
const lexical = golden("lexical.json")
for (const [name, fixture, extra] of [
  ["memory.json", memory, memory.ranking?.sourceAnchor],
  ["lexical.json", lexical, lexical.tieAnchor],
]) {
  if (
    fixture.upstreamCommit !== commit ||
    !validRange(fixture.sourceAnchor) ||
    !validRange(extra)
  ) {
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
    if (!validRange(range)) failures.push(file + ":" + (i + 1) + " invalid @aura-source")
    found = true
  }
  if (!found) failures.push(file + ": missing @aura-source")
}
if (failures.length) {
  console.error(failures.join("\n"))
  process.exit(1)
}
console.log(
  "check-anchors: verified " + targets.length + " file(s) against " + lengths.size + " sources",
)
