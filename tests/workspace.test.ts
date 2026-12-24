import { existsSync, globSync, readFileSync } from "node:fs"
import { dirname, extname, relative, resolve } from "node:path"
import { isBuiltin } from "node:module"
import { expect, test } from "vite-plus/test"
import ts from "ts-compiler"

type Manifest = {
  name: string
  private?: boolean
  dependencies?: Record<string, string>
  exports?: Record<string, string>
}

type SourceImport = { readonly id: string } | { readonly computed: true }

function imports(source: string, path: string): SourceImport[] {
  const ast = ts.createSourceFile(path, source, ts.ScriptTarget.Latest)
  const result: SourceImport[] = []

  function visit(node: ts.Node): void {
    let declaration: ts.Node | undefined
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
      declaration = node.moduleSpecifier
    else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      declaration = node.argument.literal
    } else if (ts.isExternalModuleReference(node)) {
      declaration = node.expression
    } else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === "require"))
    ) {
      const input = node.arguments[0]
      if (input && ts.isStringLiteralLike(input)) result.push({ id: input.text })
      else result.push({ computed: true })
    }
    if (declaration && ts.isStringLiteralLike(declaration)) result.push({ id: declaration.text })
    ts.forEachChild(node, visit)
  }

  visit(ast)
  return result
}

const packages = globSync("{apps,packages}/*/package.json").map((path) => ({
  path,
  root: dirname(path),
  manifest: JSON.parse(readFileSync(path, "utf8")) as Manifest,
}))
const byName = new Map(packages.map((pkg) => [pkg.manifest.name, pkg]))

function normalizeRoot(root: string): string {
  return root.replaceAll("\\", "/")
}

function isNodeHostPackage(root: string): boolean {
  const normalized = normalizeRoot(root)
  return normalized === "apps/server" || /^packages\/infra-.+-node$/.test(normalized)
}

function isServicePackage(root: string): boolean {
  return normalizeRoot(root).startsWith("packages/service-")
}

function isNodeInfraPackage(root: string): boolean {
  return /^packages\/infra-.+-node$/.test(normalizeRoot(root))
}

function packageName(id: string): string {
  return id
    .split("/")
    .slice(0, id.startsWith("@") ? 2 : 1)
    .join("/")
}

function verifyImport(
  pkg: (typeof packages)[number],
  file: string,
  id: string,
  registry: ReadonlyMap<string, (typeof packages)[number]> = byName,
): void {
  const fail = (reason: string) => new Error(`${file}: ${id} (${reason})`)
  const sourceRoot = normalizeRoot(pkg.root)
  if (id.startsWith(".")) {
    const dest = relative(resolve(pkg.root), resolve(dirname(file), id)).replaceAll("\\", "/")
    if (dest.startsWith("../") || dest === ".." || dest.startsWith("node_modules/")) {
      throw fail("use a public workspace entry, not a relative import")
    }
    if (sourceRoot === "packages/service-memory" && !dest.startsWith("src/")) {
      throw fail("relative memory imports must stay inside src")
    }
    return
  }
  if (isBuiltin(id)) {
    if (!isNodeHostPackage(sourceRoot)) {
      throw fail("Node builtins belong to apps/server or packages/infra-*-node")
    }
    return
  }
  const name = packageName(id)
  const spec = pkg.manifest.dependencies?.[name]
  if (!spec) throw fail("undeclared direct dependency")
  const workspace = registry.get(name)
  if (!workspace) return
  const target = normalizeRoot(workspace.root)
  if (!target.startsWith("packages/")) throw fail("apps cannot be imported by other workspaces")
  if (isServicePackage(sourceRoot) && isServicePackage(target) && sourceRoot !== target) {
    throw fail(
      "service packages cannot import sibling service packages; depend on contract instead",
    )
  }
  if (sourceRoot === "apps/web" && (isServicePackage(target) || isNodeInfraPackage(target))) {
    throw fail("apps/web cannot import service or Node infra packages")
  }
  if (
    (sourceRoot === "packages/contract" || sourceRoot === "packages/shared") &&
    isServicePackage(target)
  ) {
    throw fail("shared libraries cannot import service implementations")
  }
  if (isNodeInfraPackage(target) && !isNodeHostPackage(sourceRoot)) {
    throw fail("only Node hosts may import Node infra packages")
  }
  const entry = "." + id.slice(name.length)
  if (spec !== "workspace:*" || !workspace.manifest.exports?.[entry]) {
    throw fail("use workspace:* and a declared public export")
  }
}

test("each workspace owns its TypeScript and Vite build config", () => {
  expect(packages.length).toBeGreaterThanOrEqual(4)
  expect(byName.size).toBe(packages.length)
  for (const { root } of packages) {
    expect(existsSync(resolve(root, "tsconfig.json")), root).toBe(true)
    expect(existsSync(resolve(root, "vite.config.ts")), root).toBe(true)
  }
})

test("all workspaces declaring effect pin it via catalog:", () => {
  for (const { root, manifest } of packages) {
    const effectSpec = manifest.dependencies?.effect
    if (effectSpec !== undefined) {
      expect(effectSpec, `${root} must use catalog: for effect to avoid duplicate instances`).toBe(
        "catalog:",
      )
    }
  }
})

test("production imports respect declared dependencies, public entries and host boundaries", () => {
  for (const pkg of packages) {
    const files = globSync("src/**/*", { cwd: pkg.root }).filter((p) =>
      [".ts", ".tsx", ".mts"].includes(extname(p)),
    )
    for (const name of files) {
      const file = resolve(pkg.root, name)
      for (const item of imports(readFileSync(file, "utf8"), file)) {
        if (!("id" in item)) throw new Error(`${file}: use an explicit import specifier`)
        verifyImport(pkg, file, item.id)
      }
    }
  }
})

test("the memory demo uses the public entry and core imports stay inside src", () => {
  const memory = byName.get("@aura-memory/service-memory")
  if (!memory) throw new Error("Expected the memory workspace")
  const demo = resolve(memory.root, "demo.mjs")
  expect(imports(readFileSync(demo, "utf8"), demo)).toEqual([{ id: memory.manifest.name }])

  const file = resolve(memory.root, "src", "api.ts")
  expect(() => verifyImport(memory, file, "./generated/memory.ts")).not.toThrow()
  for (const id of [
    "../demo.mjs",
    "../vite.config.ts",
    "../tests/memory.test.ts",
    "../dist/index.mjs",
  ]) {
    expect(() => verifyImport(memory, file, id), id).toThrow(/stay inside src/)
  }
  expect(() => verifyImport(memory, file, "node:fs")).toThrow(/Node builtins/)
})

test("policy rejects app imports, undeclared packages, private paths, sibling services and Node in shared code", () => {
  const web = packages.find((pkg) => normalizeRoot(pkg.root) === "apps/web")
  const server = packages.find((pkg) => normalizeRoot(pkg.root) === "apps/server")
  const shared = packages.find((pkg) => normalizeRoot(pkg.root) === "packages/shared")
  const contract = packages.find((pkg) => normalizeRoot(pkg.root) === "packages/contract")
  if (!web || !server || !shared || !contract) throw new Error("Expected the starter fixtures")

  const serviceA = {
    path: "packages/service-a/package.json",
    root: "packages/service-a",
    manifest: {
      name: "@aura-memory/service-a",
      dependencies: {
        [contract.manifest.name]: "workspace:*",
        "@aura-memory/service-b": "workspace:*",
      },
      exports: { ".": "./dist/index.mjs" },
    },
  }
  const serviceB = {
    path: "packages/service-b/package.json",
    root: "packages/service-b",
    manifest: {
      name: "@aura-memory/service-b",
      dependencies: { [contract.manifest.name]: "workspace:*" },
      exports: { ".": "./dist/index.mjs" },
    },
  }
  const infraNode = {
    path: "packages/infra-storage-node/package.json",
    root: "packages/infra-storage-node",
    manifest: {
      name: "@aura-memory/infra-storage-node",
      dependencies: { [contract.manifest.name]: "workspace:*" },
      exports: { ".": "./dist/index.mjs" },
    },
  }
  const registry = new Map([
    ...byName,
    [serviceA.manifest.name, serviceA],
    [serviceB.manifest.name, serviceB],
    [infraNode.manifest.name, infraNode],
  ])

  const app = {
    ...web,
    manifest: {
      ...web.manifest,
      dependencies: {
        ...web.manifest.dependencies,
        [server.manifest.name]: "workspace:*",
        [serviceA.manifest.name]: "workspace:*",
        [infraNode.manifest.name]: "workspace:*",
      },
    },
  }
  for (const library of [contract, shared]) {
    const invalid = {
      ...library,
      manifest: { ...library.manifest, dependencies: { [serviceA.manifest.name]: "workspace:*" } },
    }
    expect(() =>
      verifyImport(
        invalid,
        resolve(library.root, "src", "fixture.ts"),
        serviceA.manifest.name,
        registry,
      ),
    ).toThrow(/shared libraries/)
  }
  const file = resolve(web.root, "src", "fixture.ts")
  expect(() => verifyImport(app, file, server.manifest.name, registry)).toThrow(/apps cannot/)
  expect(() => verifyImport(app, file, serviceA.manifest.name, registry)).toThrow(/apps\/web/)
  expect(() => verifyImport(app, file, infraNode.manifest.name, registry)).toThrow(/apps\/web/)
  expect(() => verifyImport(web, file, "unlisted-module", registry)).toThrow(/undeclared/)
  expect(() => verifyImport(web, file, contract.manifest.name + "/src/internal", registry)).toThrow(
    /public export/,
  )
  expect(() =>
    verifyImport(shared, resolve(shared.root, "src", "fixture.ts"), "node:fs", registry),
  ).toThrow(/Node builtins/)
  expect(() =>
    verifyImport(infraNode, resolve(infraNode.root, "src", "fixture.ts"), "node:sqlite", registry),
  ).not.toThrow()
  expect(() =>
    verifyImport(
      serviceA,
      resolve(serviceA.root, "src", "fixture.ts"),
      serviceB.manifest.name,
      registry,
    ),
  ).toThrow(/sibling service/)
  expect(() =>
    verifyImport(
      serviceA,
      resolve(serviceA.root, "src", "fixture.ts"),
      contract.manifest.name,
      registry,
    ),
  ).not.toThrow()
  expect(() => verifyImport(web, file, "../../../packages/shared/src/index.ts", registry)).toThrow(
    /relative import/,
  )
  expect(() => verifyImport(web, file, contract.manifest.name, registry)).not.toThrow()
  expect(imports('export * from "x"; type T = import("y").T; import(name)', "fixture.ts")).toEqual([
    { id: "x" },
    { id: "y" },
    { computed: true },
  ])
})

test("only Node hosts can consume a public Node infrastructure entry", () => {
  const name = "@aura-memory/infra-storage-node"
  const infra = {
    root: "packages/infra-storage-node",
    path: "packages/infra-storage-node/package.json",
    manifest: { name, exports: { ".": "./dist/index.mjs" } },
  }
  const registry = new Map([[name, infra]])
  const consume = (root: string) =>
    verifyImport(
      {
        root,
        path: root + "/package.json",
        manifest: { name: root, dependencies: { [name]: "workspace:*" } },
      },
      root + "/src/entry.ts",
      name,
      registry,
    )
  expect(() => consume("apps/server")).not.toThrow()
  for (const root of [
    "packages/service-algorithm",
    "packages/service-memory",
    "packages/contract",
    "packages/shared",
  ]) {
    expect(() => consume(root), root).toThrow(/Node infra/)
  }
})

test("workspace manifest dependency graph has no cycles", () => {
  const done = new Set<string>()
  function visit(name: string, parents: readonly string[]) {
    if (parents.includes(name))
      throw new Error(`Workspace cycle: ${[...parents, name].join(" -> ")}`)
    if (done.has(name)) return
    const pkg = byName.get(name)
    if (!pkg) return
    for (const dependency of Object.keys(pkg.manifest.dependencies ?? {})) {
      if (byName.has(dependency)) visit(dependency, [...parents, name])
    }
    done.add(name)
  }
  for (const name of byName.keys()) visit(name, [])
})
