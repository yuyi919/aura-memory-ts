# ADR 0004 · 基于 Forma 的记忆流程编排与 Effect v4 服务子包隔离架构

状态：提案

## 背景与约束

本仓库面向 `1-human : N-agents` 协作，固定在 Node `26.15.0`、`pnpm@12.29.0`、`typescript@7.1.2`、`vite-plus@1.10.0` 及 Ubuntu + Windows 双平台 CI 上，并沿用 [ADR 0002](0002-packed-shared-packages.md) 的 `vp pack` 预打包 `dist` 契约与 [ADR 0003](0003-effect-ui-orpc.md) 引入的 `effect@4.2.1` + oRPC v2 脚手架。

在纯 TypeScript 中手写 Effect v4 服务编排存在较高的样板噪声（`Context.Service`、`Schema.TaggedError`、`Effect.gen`、显式 `Layer` 签名），会稀释 Coding Agent 的注意力并拉高上下文占用。同时，Aura Memory 的重写核心包含 45 个复杂算法模块（BM25、MinHash-LSH BigInt、65K-bit SDR、RRF、BFS 二分图矛盾消解等），这类计算逻辑不适合重写进 DSL。因此需要明确 **Forma（记忆流程编排与契约）** 与 **纯 TypeScript（复杂算法与宿主 I/O）** 的职责红线，并通过 pnpm monorepo 子包边界将实现彼此隔离。

## 候选与取舍

| 方案                                                                                  | 核心收益                                                                                                                                                                                    | 主要代价与风险                                                                                    | 结论     |
| :------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------ | :------- |
| **A. `@forma-language/forma`（记忆流程编排 + 契约）+ 纯 TS（复杂算法 + 宿主 Layer）** | 原生 npm 分发（`0.15.0`，Node `>=22.19`）；原生 `forma mcp`（18 工具含 `apply_repair` / `describe_nodes`）；`package.json#forma` 跨包契约发现；生成物零 Forma 运行时依赖，可零重写退回纯 TS | Pre-alpha（`0.x`）API 演进快；需通过垂直 Spike 验证 `tsgo` 兼容性并维护 `src/generated/` 漂移门禁 | **推荐** |
| **B. Effektive（`srdjan/effektive-lang`）单一 DSL**                                   | 函数式直写语法、`with Service.method` 方法级能力切片、`architecture` 规则                                                                                                                   | 无 npm 包；强锁 Deno `2.9.9`；原生 Windows 未验证；跨包互操作延后；无 MCP 修复闭环                | 暂不采纳 |
| **C. Forma + Effektive 双 DSL 混用**                                                  | 兼得 Forma 契约/HTTP 与 Effektive 编排语法                                                                                                                                                  | 双倍语法上下文税、双套错误标签体系、额外边界适配器与 Deno 工具链维护                              | 否决     |
| **D. 全纯 TypeScript Effect v4（无 DSL）**                                            | 零编译器风险、生态最稳定                                                                                                                                                                    | 编排层样板代码多、Agent 上下文压缩收益低                                                          | 回滚基线 |

## 决策与非目标

### 1. Forma 与纯 TypeScript 的职责红线

- **Forma 负责（编排骨架与领域契约）**：
  - 领域 Schema、Brand/Refinement 精化约束、TaggedError 与三轴顶层 `Context.Service` 契约签名；
  - 记忆生命周期流程编排（写入 → 显著性评估 → 矛盾检测/消解 → 受控晋升门禁 → 四路召回编排 → Loss-Aware 胶囊打包 → 双时态审计记录）以及错误通道归口；
  - 对外 HTTP/RPC 接口契约声明。
- **纯 TypeScript 负责（复杂算法与宿主 I/O）**：
  - 45 个核心复杂算法模块（BM25、MinHash-LSH BigInt、65K-bit SDR、RRF 融合、BFS 二分图矛盾消解、概念聚类、时间窗口因果挖掘及所有性能热路径）**严禁重写进 Forma**，保持纯 TS 实现并遵循 `backlog/decisions/decision-2` 的上游源码行号锚定与 Golden Fixtures 校验；
  - 数据库、IndexedDB、文件系统与外部 LLM SDK 等宿主 I/O 适配均留在纯 TS `Layer` 中，通过三轴服务契约注入 Forma 编排层。

### 2. 分层与单向依赖边界（与 `decision-4` 三轴架构对齐）

保持 `apps/*` 与 `packages/*` 两层工作区布局，顶层严格维持 `backlog/decisions/decision-4` 的三个粗粒度 `Context.Service`（`Storage` / `Algorithm` / `LLM`），不在前期拆碎为大量细粒度 Context，仅在真实路线切换（如接入 WARM VSA）时再按需细分：

```text
apps/web ──────────┐
                   ├──> packages/contract（Forma 契约 + 三轴 Service Tag / Schema / Error）
apps/server ───────┼──> packages/shared（纯工具与通用组合子）
  └─> packages/service-* / infra-* ──> packages/contract, packages/shared
```

- **`packages/contract`**（`platform: "neutral"`）：存放共享 `spec/*.forma.md`（或 `.lisp`）与 `package.json#forma` 清单，导出三轴 `Context.Service` Tag、`Schema` 与 `TaggedError`（并保留现有 Todo/oRPC 契约作为 Playground 预留），零 I/O、零具体实现。
- **记忆编排与领域服务子包（`packages/service-*`）**：每个子包只负责单一边界（如记忆流程编排、纯 TS `Algorithm` 实现、`LLM` 适配），依赖 `@aura-memory/contract` 与 `@aura-memory/shared`（均用 `workspace:*`），**严禁直接导入其他 `packages/service-*`**；跨服务协作一律通过 `packages/contract` 的 Service Tag 表达，推迟至组合根装配。
- **宿主基础设施子包（`packages/infra-*`）**：若 Node 侧 `Storage`（如 `node:sqlite` / Drizzle）独立成包，仅允许 `packages/infra-*-node` 使用 Node 内置模块，且禁止被 `apps/web` 或纯算法子包导入。
- **`apps/server`**（唯一组合根）：持有 Node 平台层、环境配置与 I/O 生命周期，通过 `Layer.provide` / `Layer.provideMerge` / `Layer.mergeAll` 装配 `Storage` / `Algorithm` / `LLM` 与编排服务层。
- **`apps/web`**：仅消费 `@aura-memory/contract` 与 `@aura-memory/shared`（作为交互式 Playground 预留），严禁依赖或导入任何 `packages/service-*` 或 `packages/infra-*-node`。

### 3. Agent 上下文隔离与 `vp pack` 门面约定

- **唯一真相源**：使用 Forma 的子包将业务流程规格集中在 `spec/`（`.forma.md` / `.lisp`），由 `forma check` 与代码生成产出至 `src/generated/`。
- **防双倍上下文污染**：`src/generated/**` 标记为只读生成物，已纳入 `vite.config.ts` 的 `fmt.ignorePatterns`，并从 Agent 检索范围排除；Agent 仅阅读与修改 `spec/`，不手改 `src/generated/`。
- **显式门面导出**：子包仅维护极薄的 `src/host.ts`（将纯 TS 算法或 I/O 包装为 `Layer`）和 `src/index.ts`（显式标注类型的导出门面，规避 `TS2742` 与内部生成文件泄漏），继续沿用 `vp pack`（`unbundle: true`、`dts: true`、`exports: { enabled: true }`）并由 `scripts/smoke-packages.mjs` 验证无 `src` 独立消费。

### 4. pnpm 12 单实例 Effect 锁定与 AST 门禁扩展

当前仓库已随 [ADR 0003](0003-effect-ui-orpc.md) 在 `pnpm-workspace.yaml` 锁定 `effect: "4.2.1"`（兼容 Forma `^4.1.1`）。实施阶段在安装 `@forma-language/forma` 并更新 `pnpm-lock.yaml` 时，同步在 `pnpm-workspace.yaml` 补充 `overrides: { "effect@*": "catalog:" }` 防止多实例破坏 `Context` / `FiberRef` / `TypeId` 身份检查，并在 CI 增设 `pnpm peers check`。

实施阶段在 `tests/workspace.test.ts` 追加以下隔离校验：

1. `packages/service-*` 禁止导入其他 `packages/service-*`。
2. `apps/web` 禁止依赖或导入 `packages/service-*` 与 `packages/infra-*-node`。
3. 声明 `effect` 的工作区必须使用 `catalog:`，禁止各自锁定离散版本范围。
4. `isBuiltin` 白名单默认限于 `apps/server` 与 `packages/infra-*-node`。

### 非目标

- 本 ADR 提案不修改现有 `pnpm-lock.yaml` 与运行时依赖；实际装包与 `tests/workspace.test.ts` 变更在垂直 Spike 通过后独立提交。
- 不将 45 个核心复杂算法模块重写进 Forma。
- 不在主 CI 引入 Deno 运行时，也不把 Effektive 纳入跨平台默认工具链。

## 可重复证据

- **调研记录**：完整工具链版本核实、对比依据与参考链接见 [2026-12-22 调研讨论](../discussions/2026-12-22-forma-effektive-effect-services.md)。
- **已核实基线**：`packages/*` 采用 `vp pack`（`unbundle: true`、`dts: true`、`exports.enabled: true`）；[ADR 0003](0003-effect-ui-orpc.md) 已验证 `effect@4.2.1` + `@orpc/*` 在 `apps/server/vite.config.ts` 的 `onlyBundle` 独立生产打包与 `scripts/smoke-production.mjs` 可用。
- **落地前 1 小时垂直 Spike 验收项（通过后方可全面铺开）**：
  1. 仅选取最短记忆流程闭环（如 `remember`：Schema 校验 → 调用纯 TS `Algorithm` stub → 调用 `Storage` stub → 归口 `StorageError`）用 Forma 编写。
  2. 验证 `@forma-language/forma@0.15.0` 生成的 Effect 4 TS 能在 `typescript@7.1.2`（`tsgo` + `exactOptionalPropertyTypes` + `verbatimModuleSyntax`）下零报错通过 `vp pack`、`scripts/smoke-packages.mjs` 与 `vite-plus/test`（`vitest@5.1.2`）隔离单测。
  3. 验证 `pnpm@12.29.0` 在 `peerDependencies` 中使用 `catalog:` 是否已修复 `pnpm#14361`，并通过 `pnpm peers check` 与 `vp why effect` 确认工作区仅存在唯一 `effect@4.2.1` 实例。

## 回滚与复查条件

- **零重写逃生舱（回滚至方案 D：全纯 TS Effect 4）**：由于 Forma 生成的是**零 Forma 运行时依赖的标准 Effect 4 TypeScript**，若 1 小时 Spike 发现生成产物与 `typescript@7.1.2` / `vp pack` 存在阻塞性类型摩擦，或 `0.x` 小版本升级维护成本高于省下的 Agent 上下文收益，可直接移除 `spec/` 与 Forma 编译链路，将已提交的 `src/generated/*.ts` 转为普通手写 TS 文件接管，保留三轴契约、子包隔离与全部纯 TS 算法实现，无需重写。
- **触发复查 Effektive**：若 Effektive 发布稳定 npm 包、解除 Deno `2.9.9` 硬锁、补齐跨包互操作并验证原生 Windows CI，可重新评估其作为编排层可选编译器的可行性。
