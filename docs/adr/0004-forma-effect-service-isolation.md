# ADR 0004 · 基于 Forma 的 Effect v4 服务子包隔离架构

状态：提案

## 背景与约束

本模板面向 `1-human : N-agents` 协作，固定在 Node `26.15.0`、`pnpm@12.29.0`、`typescript@7.1.2`、`vite-plus@1.10.0` 及 Ubuntu + Windows 双平台 CI 上，并沿用 [ADR 0002](0002-packed-shared-packages.md) 的 `vp pack` 预打包 `dist` 契约。

在纯 TypeScript 中手写 Effect v4 服务存在较高的样板噪声（`Context.Service`、`Schema.TaggedError`、`Effect.gen`、显式 `Layer` 签名），会稀释 Coding Agent 的注意力并拉高上下文占用。需要引入高信息密度的 DSL 来压缩业务规格上下文，同时利用 pnpm monorepo 子包边界将各服务实现彼此隔离，避免单次任务上下文横向扩散。

## 候选与取舍

| 方案 | 核心收益 | 主要代价与风险 | 结论 |
| :--- | :--- | :--- | :--- |
| **A. `@forma-language/forma` 单一 DSL + 纯 TS Effect 4 宿主层** | 原生 npm 分发（`0.15.0`，Node `>=22.19`）；原生 `forma mcp`（18 工具含 `apply_repair` / `describe_nodes`）；`package.json#forma` 跨包契约发现；覆盖 `http-api`/`rpc`/`cluster` | Pre-alpha（`0.x`）API 演进快；需补齐 `src/generated/` 漂移门禁 | **推荐** |
| **B. Effektive（`srdjan/effektive-lang`）单一 DSL** | 函数式直写语法、`with Service.method` 方法级能力切片、`architecture` 规则 | 无 npm 包；强锁 Deno `2.9.9`；原生 Windows 未验证；跨包互操作延后；无 MCP 修复闭环 | 暂不采纳 |
| **C. Forma + Effektive 双 DSL 混用** | 兼得 Forma 契约/HTTP 与 Effektive 编排语法 | 双倍语法上下文税、双套错误标签体系、额外边界适配器与 Deno 工具链维护 | 否决 |
| **D. 纯 TypeScript Effect v4（无 DSL）** | 零编译器风险、生态最稳定 | 样板代码多、Agent 上下文压缩收益低 | 回滚基线 |

## 决策与非目标

### 1. 分层与单向依赖边界

保持 `apps/*` 与 `packages/*` 两层工作区布局，新增隔离服务子包采用 `packages/service-*` 命名：

```text
apps/web ──────────┐
                   ├──> packages/contract（Forma 契约 + Effect 4 Service Tag / Schema / Error）
apps/server ───────┼──> packages/shared（纯工具与通用组合子）
  └─> packages/service-* ──> packages/contract, packages/shared
```

- **`packages/contract`**（`platform: "neutral"`）：存放共享 `spec/*.forma.md`（或 `.lisp`）与 `package.json#forma` 清单，只导出 Effect 4 `Context.Service` Tag、`Schema` 与 `TaggedError`，零 I/O、零具体实现。需要更细粒度依赖切片时，按能力拆细 Service Tag。
- **`packages/service-*`**（隔离服务子包）：每个子包只实现单一领域服务，依赖 `@aura-memory/contract` 与 `@aura-memory/shared`（均用 `workspace:*`），**严禁直接导入其他 `packages/service-*`**；跨服务协作一律通过 `packages/contract` 的 Service Tag 表达，推迟至组合根装配。
- **`apps/server`**（唯一组合根）：持有 Node 平台层、数据库/外部 I/O 驱动、环境配置，并用 `Layer.provide` / `Layer.provideMerge` / `Layer.mergeAll` 装配所有 `service-*` 的 Live Layer。
- **`apps/web`**：仅消费 `@aura-memory/contract` 与 `@aura-memory/shared`，严禁依赖或导入任何 `packages/service-*`。

### 2. Agent 上下文隔离与 `vp pack` 门面约定

- **唯一真相源**：各子包的业务规格集中在 `spec/`（`.forma.md` / `.lisp`），由 `forma check` 与代码生成产出至 `src/generated/`。
- **防双倍上下文污染**：`src/generated/**` 标记为只读生成物，纳入 `vite.config.ts` 的 `fmt.ignorePatterns` 与 Agent 检索忽略规则；`AGENTS.md` 明确指引 Agent 阅读与修改 `spec/` 而非 `src/generated/`。
- **显式门面导出**：子包仅维护极薄的 `src/host.ts`（纯 I/O 边界适配）和 `src/index.ts`（显式标注类型的导出门面，规避 `TS2742` 与内部生成文件泄漏），继续沿用 `vp pack`（`unbundle: true`、`dts: true`、`exports: { enabled: true }`）并由 `scripts/smoke-packages.mjs` 验证无 `src` 独立消费。

### 3. pnpm 12 单实例 Effect 锁定与 AST 门禁扩展

当前仓库已随 [ADR 0003](0003-effect-ui-orpc.md) 在 `pnpm-workspace.yaml` 锁定 `effect: "4.2.1"`（兼容 Forma `^4.1.1`）；实施阶段在运行 `pnpm install` 更新锁文件时补充，并配置 `overrides: { "effect@*": "catalog:" }` 防止多实例破坏 `Context` / `FiberRef` / `TypeId` 身份检查；CI 增设 `pnpm peers check`。

实施阶段在 `tests/workspace.test.ts` 追加以下隔离校验：
1. `packages/service-*` 禁止导入其他 `packages/service-*`。
2. `apps/web` 禁止依赖或导入 `packages/service-*`。
3. 声明 `effect` 的工作区必须使用 `catalog:`，禁止各自锁定离散版本范围。
4. `isBuiltin` 白名单默认仍限于 `apps/server`（确需独立 Node 基础设施子包时，仅按 `packages/infra-*` 显式放行）。

### 非目标

- 本 ADR 提案不修改现有 `pnpm-lock.yaml` 与运行时依赖；实际装包与 `tests/workspace.test.ts` 变更在 Spike 通过后独立提交。
- 不在主 CI 引入 Deno 运行时，也不把 Effektive 纳入跨平台默认工具链。

## 可重复证据

- **调研记录**：完整工具链版本核实、对比依据与参考链接见 [2026-12-22 调研讨论](../discussions/2026-12-22-forma-effektive-effect-services.md)。
- **已核实的模板基线**（提交 `26cc76a`）：`packages/*` 均采用 `vp pack`（`unbundle: true`、`dts: true`、`exports.enabled: true`），`tests/workspace.test.ts` 通过 `ts-compiler`（TS 6 API）校验 AST 导入边界，`tests/docs-drift.test.ts` 校验文档链接与 `AGENTS.md` 精简度（`<= 100` 行）。
- **未验证项（落地前必须完成的 Spike）**：
  1. `@forma-language/forma@0.15.0` 生成的 Effect 4 TS 能否在 `typescript@7.1.2`（`tsgo` + `exactOptionalPropertyTypes` + `verbatimModuleSyntax`）下零报错通过 `vp pack` 与 `scripts/smoke-packages.mjs`。
  2. `pnpm@12.29.0` 在 `peerDependencies` 中使用 `catalog:` 是否已修复 `pnpm#14361`，以及 `pnpm peers check` 输出。
  3. `packages/service-*` 使用 `Layer.succeed` 在 `vite-plus/test`（`vitest@5.1.2`）中的隔离测试体验，以及 `apps/server/vite.config.ts` 的 `onlyBundle` 对 `effect` 打包产物的影响。

## 回滚与复查条件

- **触发回滚至方案 D（纯 TS Effect 4）**：若 Spike 发现 Forma 生成产物与 `typescript@7.1.2` / `vp pack` 存在阻塞性类型不兼容，或 `0.x` 小版本升级频繁破坏已有 `.forma.md` 契约且维护成本高于省下的 Agent 上下文收益，则移除 `spec/` 与生成链路，保留 `packages/service-*` 分层、pnpm 单实例锁定与 `tests/workspace.test.ts` 隔离规则，直接手写 `Context.Service` + `Schema`。
- **触发复查 Effektive**：若 Effektive 发布稳定 npm 包、解除 Deno `2.9.9` 硬锁、补齐跨包互操作并验证原生 Windows CI，可重新评估其作为纯领域编排子包可选编译器的可行性。
