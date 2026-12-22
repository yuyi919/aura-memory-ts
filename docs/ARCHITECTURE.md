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
- 引入 Aura Memory 核心服务子包时，顶层严格维持三轴 `Context.Service`（`Storage` / `Algorithm` / `LLM`，见 `backlog/decisions/decision-4`）：领域与服务子包仅依赖 `packages/contract` 与 `packages/shared`，严禁彼此直引，由 `apps/server` 组合根统一装配 `Layer`；拟采用 Forma 负责记忆流程编排与契约、纯 TypeScript 持有 45 个核心复杂算法与宿主 I/O（待 1 小时垂直 Spike 验收，支持零重写退回纯 TS），详见提案 [ADR 0004](adr/0004-forma-effect-service-isolation.md)。
- 算法库选型与复核条件见已采纳的 [ADR 0005](adr/0005-algorithm-library-adoption-boundaries.md)，首个闭环优先采用经验证更简单的方案，记录计算差异、领域约束和后续替换条件。
