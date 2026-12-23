# Forma 单模块 remember 验证

**Go，限单模块。** 从 `work@a7999a3` 切出本地 `spike/forma-vertical`。Linux x64，2026-12-22 UTC 14:35:05 开始，14:37:45 全仓测试运行，14:38:08 已完成独立消费和实例检查，约 3 分钟。人工评审已通过，[ADR 0004](../../docs/adr/0004-forma-effect-service-isolation.md) 已采纳单模块编排边界，跨包代码生成仍需单独验证。

## 复现与实测输出

从仓库根执行，Cloud 预置工具链可先 `source ../.devtools/env.sh`。下面是实际命令与关键输出节选。

```bash
d=packages/service-forma-spike
node -v                         # v26.15.0
pnpm -v                         # 12.29.0
pnpm exec tsc -v                # Version 7.1.2
pnpm exec vp --version          # vp v1.10.0
pnpm view @forma-language/forma dist-tags version dependencies peerDependencies peerDependenciesMeta engines --json
# latest 0.22.0, node >=22.19, effect ^4.1.1, @modelcontextprotocol/sdk ^1.32.2 (optional)
pnpm install --frozen-lockfile  # Lockfile passes supply-chain policies
pnpm --dir "$d" run generate    # forma check spec/remember.lisp && node generate.mjs
# 0 errors, 0 warnings
pnpm --dir "$d" run check:generated  # 0 errors, 0 warnings
pnpm exec tsc -p "$d"           # exit 0
pnpm --dir "$d" exec vp pack
# Emit types with TypeScript Go
# 6 files, total: 2.69 kB
pnpm exec vp test run tests/{docs-drift,workspace,task-plan}.test.ts packages/service-forma-spike/tests --reporter=verbose
# Test Files  4 passed (4)
# Tests  13 passed (13)
pnpm peers check                # No peer dependency issues found
pnpm exec vp why effect         # Found 1 version of effect
pnpm run verify                 # Tests  18 passed (18)
# vp run: 10/10 successful.
pnpm --dir "$d" run smoke
# Isolated package.json + dist with effect@4.2.1, no src or resolvable Forma
# ESM passed schema rejection, both optional shapes and StorageError propagation
# TypeScript 7.1.2 strict NodeNext consumer passed
# Rejected raw ID (TS2322), explicit undefined (TS2379), missing Storage (TS2375)
```

`vp pack` 提示 `TypeScript Go is experimental. Some options will be unavailable.`，实际成功生成分离 ESM 与声明。子包继承根基线 ES2023、types 空数组、strict、exactOptionalPropertyTypes、verbatimModuleSyntax 和 skipLibCheck。另用独立 NodeNext 消费方关闭 skipLibCheck。根 smoke 仅覆盖原有库，必须另跑本包 smoke。

## 生成与限制

完整模块通过 CLI 校验。直接将含末尾 export 的源文本传给单程序生成器可以复现下列限制。

```bash
(cd packages/service-forma-spike && node --input-type=module <<'JS'
import { readFileSync } from "node:fs"
import { generateEffectProgram } from "@forma-language/forma/mechanics"
const sourceId = "spec/remember.lisp"
console.log(generateEffectProgram(readFileSync(sourceId, "utf8"), { sourceId }).diagnostics)
JS
)
# mechanics/top-level-form
# Top-level expressions are not part of an Effect program; put them in a define.
```

[生成脚本](generate.mjs) 只剥离已核对的最后一条导出清单，再调用 `generateEffectProgram(program, { sourceId })`。清单变化时拒绝生成。此适配仅限该单文件，不支持任意导入、导出或多模块链接。完整模块另试 `linkEffectModules`，输出包含改写过的符号和服务键，未采用。生成物保持原样，构建前重新生成到内存比对。以下节选来自 [生成文件](src/generated/remember.ts)。

```text
import { Context, Effect, Schema } from "effect";
export const MemoryId = Schema.String.pipe(Schema.brand("MemoryId"));
  note: Schema.optionalKey(Schema.String),
    const storage = yield* Storage;
    return yield* storage.save(input);
```

纯 TS 内存 Layer 将重复 ID 转成 StorageError，断言失败不覆盖原值。该行为只是测试桩。首次 verify 的任务图比预期多出 `"packages/service-forma-spike#build:unit"`，已把新目标加入全仓精确断言，Web 仍只构建原有两个库。没有改动应用和既有子包。

## 依赖隔离

Forma 仅为试验包的开发依赖。第一次 `pnpm install` 输出 `Packages: +1 (99% reused)`。未启动 MCP，SDK 仅有可选 peer 元数据，未安装；启用 MCP 需另外评估其依赖树。用下列探针核对实际解析和模块身份。

```bash
node --input-type=module <<'JS'
import { createRequire } from "node:module"
import { realpathSync } from "node:fs"
import { pathToFileURL } from "node:url"
import assert from "node:assert/strict"
const roots = ["apps/server", "apps/web", "packages/contract", "packages/service-forma-spike",
  "packages/service-forma-spike/node_modules/@forma-language/forma", "apps/server/node_modules/@orpc/effect"]
const resolvers = roots.map(p => createRequire(realpathSync(p + "/package.json")))
const paths = resolvers.map(r => r.resolve("effect"))
const contexts = await Promise.all(paths.map(async p => (await import(pathToFileURL(p))).Context))
assert.equal(new Set(paths).size, 1)
assert.equal(new Set(contexts).size, 1)
console.log("6 resolvers, 1 effect entry, 1 Context")
assert.throws(() => resolvers[4].resolve("@modelcontextprotocol/sdk/server/index.js"), {code:"MODULE_NOT_FOUND"})
console.log("MCP SDK absent")
JS
# 6 resolvers, 1 effect entry, 1 Context
# MCP SDK absent
```

另在空临时工作区验证 pnpm 的 peer catalog 展开。根清单依赖 `effect: "catalog:"`、`lib: "workspace:*"`，lib@0.0.0 仅声明 `peerDependencies.effect: "catalog:"`。工作区包含 lib，使用相同 effect catalog 和 override。执行 `pnpm install && pnpm peers check && pnpm --dir lib pack && tar -xOf lib/*.tgz package/package.json`，得到 `No peer dependency issues found` 和 `"peerDependencies": { "effect": "4.2.1" }`。结论限该组合，不推断其他 pnpm 版本或无 override 的行为。

未验证 Windows、MCP、多模块契约发现和长期升级成本。若后续出现阻断，按 ADR 0004 保留 TS 输出与 Layer，移除 Forma 生成链。
