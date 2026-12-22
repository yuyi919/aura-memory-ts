---
name: forma
description: "在 aura-memory-ts 中使用 @forma-language/forma 编写、检查、修复或生成 Effect v4 记忆流程编排与契约（.lisp、forma:effect、forma mcp、src/generated/）时使用。纯 TS 复杂算法模块、宿主 I/O Layer 与普通 TypeScript 代码不触发。"
---

# Forma（Effect v4 记忆编排与契约）

仅用于本仓 [ADR 0004](../../../docs/adr/0004-forma-effect-service-isolation.md) 划定的**记忆流程编排与契约层**。语法与 Effect 映射速查见 [effect-syntax.md](references/effect-syntax.md)。

## 职责红线

- **适合放进 `.lisp`**：`type`（Schema 契约、`Brand`、`Tagged` 联合）、`error`（`Schema.TaggedError`）、`service`（`Context.Service` 接口）、记忆生命周期状态编排（如 `remember` / `recall` / `consolidate` / `forget` / `context_capsule`）以及声明式错误恢复与 `layer` 组合。
- **禁止放进 `.lisp`**：45 个核心复杂算法（BM25、MinHash-LSH、SDR、RRF、BFS 等）留在纯 TS `Algorithm` 包；数据库、HTTP、文件系统、`Effect.promise` 等 I/O 留在宿主 `Storage` / `LLM` Layer。
- **产物边界**：生成的 TypeScript 统一落到 `src/generated/`，对外只通过 `vp pack` 预打包出口暴露；最终 `dist/` 零 Forma 运行时依赖。

## 编写与检查工作流

1. **优先走 `forma mcp`**：本地启用 `forma mcp`（`npx forma mcp`，可选 `--semantic`）时，先用 `describe` 查当前模块词表，用 `check` 获取带行列号和 `RepairPlan` 的诊断，用 `apply_repair` 或 `format` 修复与格式化，用 `explain` 查诊断码；多组纯输入探针合并进单个 vector（如 `[(f 1) (f 2)]`）一次求值。
2. **代码生成与校验**：
   - 生成 Effect v4 TypeScript 可使用 `@forma-language/forma/mechanics` 的 `generateEffectProgram(source, { sourceId })` 或项目约定的生成脚本，仅在 `ok: true` 时写入 `src/generated/`。
   - 改动后必须依次通过 `forma check`、`vp pack`（或 `pnpm run build:packages`）、`vite-plus/test` 与 `pnpm peers check`。
3. **依赖锁定**：使用 `@forma-language/forma` 时，确保工作区 `pnpm-workspace.yaml` 的 `overrides` 锁定 `effect@*: "catalog:"`，防止出现双份 `effect` 实例。

## 高频踩坑（模型易错点）

- **数值严格区分**：`Int`（`0`）与 `Float`（`0.0`）不自动互转；`Number` / `Num` 已废弃；`/` 永远返回 `Float`，整数除法用 `quot`。
- **可选与空值区分**：可省略字段用 `(Optional T)`，允许 `null` 的必填字段用 `(Nullable T)`，显式存在/缺失值用 `(Option T)`（`Some` / `None`）；不能把 `(Option T)` 直接赋给 `(Optional T)` 字段。
- **服务方法无需求集**：`(service Storage (: save (-> Memory (Effect Unit [StorageError]))))` 中方法签名不能声明 requirements；依赖必须写在对应 `layer` 上。
- **显式导出与命名**：每个 `.lisp` 文件隔离，公开签名引用到的所有类型都必须一起 `(export ...)`；避免 kebab-case 与 camelCase 撞名（如 `foo-bar` 与 `fooBar`）、避免使用 `Effect`/`Math` 等模块保留名、error 字段禁止命名为 `_tag`。
- **无隐式真值与引用相等**：`if`/`when`/`unless`/`cond` 条件必须是 `Bool`；`=` 和 `includes?` 仅支持原始值、枚举和 `Brand`，不能直接比较 record。
