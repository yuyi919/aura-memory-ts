# 架构与依赖方向

```text
apps/web ─┐
          ├─> packages/contract（协议）
apps/server┘
apps/web ─┐
          ├─> packages/shared（纯工具）
apps/server┘
```

- Web 只认识公开协议与纯工具，不引用 Server 源码。API 是运行时边界；Client 对未知响应做合同解码，Server 验证输入。健康检查和不存在的 API 路径不伪装成页面。
- Server 的 `createApp` 不启动监听；`server.ts` 管理端口、信号与静态目录。测试可用临时端口。构建包含应用及其运行时第三方依赖，Node 内置模块由 Node 提供。
- 每个 workspace 都有自己的 `tsconfig.json`。共享源码包不声明 DOM/Node 全局；Web 启用 DOM，工具配置仍可使用 Node 类型。Server 无 DOM。根项目负责全局工具和边界测试。新增包遵守同一约定。
- `packages/*` 统一用 `vite.config.ts` 的 `pack` 构建。默认 `unbundle: true` 保留模块结构，生成 ESM 和声明，`exports.enabled: true` 管理公开出口；只有 `entry` 指定的入口公开，不把内部文件全暴露出去。应用从生成的 `dist` 消费，不配指向源码的替代导出。见 [ADR 0002](adr/0002-packed-shared-packages.md)。
- 现有 `apps/server`、`apps/web`、`packages/contract` 与 `packages/shared`（含基于 Effect UI + oRPC v2 的 Todo 示例，见 [ADR 0003](adr/0003-effect-ui-orpc.md)）作为后续 Aura Memory 服务实现与交互式 Playground 的脚手架预留。

## Aura Memory 重写边界

- [源码清单](../backlog/docs/plans/doc-1%20-%20Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md)按文件分类。89 个 Rust 源文件中，44 个完整移植，14 个选择性移植，31 个不移植原实现。后者包括 6 个由现成存储方案接管的文件。清单中的 TS 路径为规划主落点，随实际功能建包。
- 按 [ADR 0004](adr/0004-forma-effect-service-isolation.md)，`packages/contract` 定义 `Storage`、`Algorithm`、`LLM` 三个顶层 `Context.Service`。服务包之间通过契约协作，只依赖工作区内的 `contract` 与 `shared`。`apps/server` 统一装配 `Layer`。单模块 Forma 验证限于 `packages/service-forma-spike`，跨包生成待验证。
- `Storage` 的目标是 Node 26 内置 `node:sqlite`、浏览器 IndexedDB 和测试用内存 Map。宿主适配层持有 I/O。纯算法包和 Web 不得直接或间接引入 Node 基础设施。Phase 1 验证最小存储契约与内存层，生产持久化留到 Phase 5。
- 算法库选型与复核条件见已采纳的 [ADR 0005](adr/0005-algorithm-library-adoption-boundaries.md)，首个闭环优先采用经验证更简单的方案，记录计算差异、领域约束和后续替换条件。
