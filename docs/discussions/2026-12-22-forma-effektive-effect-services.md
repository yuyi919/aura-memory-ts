# 2026-12-22 · 使用 Forma / Effektive 编写 Effect v4 服务的 pnpm 子包隔离调研

> 2026-12-24 复核。下文保留调研时的估算和提案状态。当前范围以[源码清单](../plans/aura-memory-rewrite-roadmap.md)的 44 项完整移植、14 项选择性移植和 31 项排除或替换为准。[ADR 0004](../adr/0004-forma-effect-service-isolation.md) 已采纳单模块 Forma 编排，跨包生成仍待验证。

## 背景

评估在 `ts-workspace-template`（Node `26.15.0`、`pnpm@12.29.0`、`typescript@7.1.2`、`vite-plus@1.10.0`、Ubuntu + Windows CI）上引入 DSL 编写 Effect 服务的方案。核心动机不是追求人类语法偏好，而是**面向 Multi-Agent 协作压缩上下文体积、降低高信息密度引发的注意力丢失**，同时通过 pnpm monorepo 子包边界将服务实现彼此隔离。

## 调研依据（截至 2026-12-22）

### 1. `@forma-language/forma`

- **定位与版本**：MIT 协议的 Pre-alpha（`0.x`）静态类型 Lisp（`.lisp` / `.forma.md`），具备 Hindley-Milner 类型推断与能力/错误集检查，编译输出原生 Effect v4 TypeScript 与 Effect Schema；npm 最新版本 `0.15.0`（0 运行时依赖，ESM + CJS，要求 Node `>=22.19`）。
- **Effect 兼容性**：**仅支持 Effect v4**（peer `effect@^4.1.1`，与仓库当前锁定的 `effect@4.2.1` 兼容），生成 `Context.Service`、`Schema.TaggedError`、`Schema.Class`、`Layer`、`Effect.gen`，并提供 `forma:effect/http-api`、`rpc`、`cluster` 虚拟模块与 `generateEffectSystem`。
- **单向出口与互操作边界**：Forma 代码无法直接导入现有 TS 函数/类型或调用 npm 包；现有 TS 复杂算法与 I/O 服务需在 Forma 侧声明 `(service ...)` 契约，在宿主 TS 侧通过 `Layer` 反向注入。生成产物零 Forma 运行时依赖。
- **Monorepo 与 Agent 能力**：
  - 原生支持 `package.json#forma` 清单与 `node_modules/` 向上发现，可将共享契约放入 `packages/contract` 供各子包直接解析。
  - 原生提供 `forma mcp`（18 个结构化工具，含 `check`、`run`、`format`、`apply_repair`、`describe_nodes`、结构化 `edit`、`semantic_verify`），可直接接入编码 Agent 形成确定性修复闭环。
- **已知约束**：Pre-alpha 阶段 API/ABI 仍有破坏性演进；文档版本滞后于 npm；产物缓存尚未实现；`forma run` 在独立受限 Node 进程执行（Node 25+ 禁用网络、空环境变量、256 MB 堆上限、10s 超时，`Config` 需提供 `:default`）；`/editor/*` 与 `/language-server` 子路径依赖可选 peer。

参考：[Forma](https://forma-lang.com/)、[Architecture](https://forma-lang.com/architecture)、[Publishing](https://forma-lang.com/publishing)、[Modules](https://forma-lang.com/modules)、[Effect System](https://forma-lang.com/effect/system)、[MCP](https://forma-lang.com/mcp)、[npm.io](https://npm.io/package/@forma-language/forma)。

### 2. Effektive（`srdjan/effektive-lang`）

- **定位与版本**：MIT 协议的独立函数式语言（`.eff` / `.effi`），明确受 `forma-lang.com/effect` 启发，编译到 TypeScript + `.ts.map`；GitHub 最新源码 `0.27.1`（无 npm 包，无正式 GitHub Release/Tag，需本地 `deno task package` 打包）。
- **Effect 兼容性**：**仅支持 Effect v4**（锁定 `effect@4.1.2` 与 `@effect/platform-node@4.1.2`），面向 `Effect`、`Context`、`Layer`、`Option`、`Schema`、`Stream`、`Sink`、`Schedule`、`Redacted`。
- **语言亮点**：纯函数 `=>` 与副作用 `~>` 区分、方法级能力注入（`with Shelf.find | Ledger.record`）、模块前缀错误标签（如 `"library#NoCopies"`）、`secret`/`declassify` 信息流检查、`architecture` 规则（如 `forbidClock`、`forbidRandom`）、`effektive check --fix` 与 `effektive interface`/`diff` SemVer 契约比对。
- **已知约束**：
  - **强锁 Deno `2.9.9`**，打包后的 CLI / LSP / VS Code 扩展会主动拒绝其他 Deno 版本。
  - **原生 Windows 未验证**（`docs/status.md` 明确记录），与本模板的 Ubuntu + Windows 双平台 CI 冲突。
  - **跨包互操作延后**（`docs/status.md` Gap 9），缺少类似 `package.json#forma` 的 pnpm 跨包发现。
  - 自创语法在 LLM 预训练中先验极低，且无原生 MCP 结构化修复接口。

参考：[srdjan/effektive-lang](https://github.com/srdjan/effektive-lang)、[srdjan/effektive](https://github.com/srdjan/effektive)。

### 3. 本模板与 pnpm 12 + Effect v4 交互约束

- **预打包 `dist` 契约**：本模板遵循 [ADR 0002](../adr/0002-packed-shared-packages.md)，所有 `packages/*` 由 `vp pack`（`unbundle: true`、`dts: true`、`exports: { enabled: true }`）生成 `dist/`，且 `typescript@7.1.2` 下 `vp pack` 默认使用 `tsgo` 生成声明文件（[Vite+ Migration Rules](https://viteplus.dev/guide/migrate-rules)）。
- **单实例 `effect` 约束**：pnpm 中一旦出现多份 `effect`（或测试混用 `src/*.ts` 与 `dist/*.mjs`），非全局 `Symbol`（`TypeId`、`FiberRef`、内部 `Context` 键）会失配导致运行时静默失效。仓库当前已随 [ADR 0003](../adr/0003-effect-ui-orpc.md) 锁定 `effect@4.2.1` 并验证服务端打包，后续装包时需补上 `overrides: { "effect@*": "catalog:" }` 并配合 `pnpm peers check`（[pnpm peers](https://pnpm.io/cli/peers)）校验。
- **`TS2742` 与显式门面导出**：pnpm 嵌套 `.pnpm/` 路径下直接导出未标注类型的 Effect `Layer` 易触发 `TS2742`（[typescript-go#2233](https://github.com/microsoft/typescript-go/issues/2233)），子包应仅在 `src/index.ts` 手写显式标注类型的导出门面，不暴露内部生成的模块。
- **pnpm 12 `peerDependencies` 留意项**：`pnpm@12.0.0–12.1.0` 曾存在 `peerDependencies` 内 `catalog:` 不展开回归（[pnpm#14361](https://github.com/pnpm/pnpm/issues/14361)），在 `pnpm@12.29.0` 中使用前需实测确认。

## 已确认项

1. **单一 DSL + 清晰分工**：在“只要 Agent 接受语法即可”的前提下，采用 **`@forma-language/forma` 负责记忆流程编排与契约 + 纯 TypeScript 负责 45 个核心复杂算法与宿主 I/O**，顶层严格对齐 `backlog/decisions/decision-4` 的三轴 `Context.Service`（`Storage` / `Algorithm` / `LLM`）。
2. **上下文防双倍污染**：DSL 源码（`spec/*.forma.md`）作为编排层唯一真相源；编译产物隔离至 `src/generated/`，已纳入 `vite.config.ts` 的 `fmt.ignorePatterns` 并从 Agent 检索范围排除。
3. **正式提案与逃生舱**：沉淀为 [ADR 0004](../adr/0004-forma-effect-service-isolation.md)（状态：`提案`），先通过 1 小时垂直 Spike 验收；若摩擦过大，可直接将无运行时依赖的 `src/generated/*.ts` 转为手写 TS 零重写接管。

## 未决项（实施前 1 小时垂直 Spike 清单）

1. **最短记忆闭环 × TS 7.1.2 (`tsgo`) 实测**：仅用 Forma 编写一条最短流程（如 `remember` 写入流），验证生成 TS 能否直接通过本模板的 `exactOptionalPropertyTypes: true`、`noUncheckedIndexedAccess: true`、`verbatimModuleSyntax: true`、`vp pack`、`scripts/smoke-packages.mjs` 与 `vite-plus/test`（`vitest@5.1.2`）隔离单测。
2. **`pnpm@12.29.0` `peerDependencies` 中的 `catalog:` 展开实测**：安装 Forma 后运行 `pnpm peers check` 与 `vp why effect`，确认工作区仅存在唯一 `effect@4.2.1` 实例。
