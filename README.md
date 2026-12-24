# Aura Memory TS

本仓库按[固定源码清单](docs/plans/aura-memory-rewrite-roadmap.md)将 Aura Memory 重写为可在 Node 26 和浏览器使用的纯 TypeScript 核心。重写范围、分包边界与验收要求见[架构](docs/ARCHITECTURE.md)和[重写规范](docs/REWRITE_STANDARDS.md)。

[记忆服务](packages/service-memory/README.md)支持内存写入、同一命名空间内的词法召回和按估算预算打包。运行下列命令查看完整流程。示例使用合成数据，无需模型或数据库。

```sh
pnpm install --frozen-lockfile
pnpm run demo:memory
```

演示会在两个分区中写入同一 ID。查询 `observatory` 只命中该分区的正文，预算 25 时末尾为 `🌌…`。关闭实例后记录释放。测试和运行时都默认使用纯 TS BM25。需要旧排名时，显式使用 `createMemory(MiniSearchMemory)`。

运行 `pnpm run eval:lexical` 比较两套 Layer 在[多文档题集](fixtures/evaluation/README.md)上的命中、顺序与胶囊差异。选型和存储下推边界见 [ADR 0008](docs/adr/0008-lexical-default-and-storage-search.md)。

Node 26 宿主可以用 [SQLite 存储 Layer](packages/infra-storage-node/README.md) 在重启后保留记录。默认用 FTS5 下推词法查询，若需保持纯 TS 的分数和排序，装配时传入 `{ pushdown: false }` 并配合 `Bm25Algorithm`。本地记忆演示和 Todo 仍使用内存。

运行 `pnpm run status:port` 查看按 Phase 分组的[移植进度](docs/REWRITE_STANDARDS.md)。追加 `--files` 可展开每个保留文件的状态。

## 工作区

浏览器应用仍运行 Todo 示例，使用 Effect 4 内置 UI 和 oRPC v2 调用 Node 服务。另保留独立的 [Forma 单模块试验](packages/service-forma-spike/README.md)。

| 工作区                         | 负责什么                             | 制品                             |
| ------------------------------ | ------------------------------------ | -------------------------------- |
| `apps/web`                     | 浏览器 UI、HTTP 调用与失败状态       | `vp build` → `dist/`             |
| `apps/server`                  | Node HTTP API 与静态资源服务         | `vp pack` → `dist/server.mjs`    |
| `packages/contract`            | 共享路径、类型、运行时 DTO 解码      | `vp pack` + `unbundle` → `dist/` |
| `packages/shared`              | 与宿主无关的纯函数                   | `vp pack` + `unbundle` → `dist/` |
| `packages/infra-storage-node`  | Node 内置 SQLite 持久化与 FTS5 检索  | `vp pack` + `unbundle` → `dist/` |
| `packages/service-memory`      | 可替换的内存存储、词法检索、胶囊编排 | `vp pack` + `unbundle` → `dist/` |
| `packages/service-forma-spike` | 单模块编排、生成校验与独立消费       | `vp pack` + `unbundle` → `dist/` |

## 运行 Todo 示例

使用 `.node-version` 固定的 Node 26 和 `package.json` 固定的 pnpm。

```sh
pnpm install --frozen-lockfile
pnpm run dev
```

开发先构建 `packages/*`，再启动两个应用及 `contract`、`shared` 的监听。打开 <http://127.0.0.1:5173>，新增任务后刷新页面，确认它仍在列表中。改名、勾选完成，切换 Active 和 Completed 验证筛选，再删除任务。开发服务器通过代理访问 3001 端口的 `/api/rpc`。

任务保存在 Node 服务实例的内存中，所有访问者共享。服务重启（包括开发时服务端热重启）会恢复四条示例任务。可在浏览器开发者工具中阻止 `*/api/rpc/list` 后刷新页面，解除阻止并点击 Try again 验证恢复。

运行 `pnpm run verify` 执行自动检查。单独验证生产制品前先停止开发服务，释放 3001 端口。

```sh
pnpm run build
pnpm run test:packages
pnpm --dir packages/service-forma-spike run smoke
pnpm run test:production
pnpm run start
```

打开 <http://127.0.0.1:3001>。可只部署两份 `dist/` 并保留 `apps/{web,server}/dist/` 的相对位置，由 Node 启动 Server。示例只绑定本机，不含 TLS、认证、数据库、部署或生产运维配置。

## 跟进重写任务

工作区已初始化。按 [Backlog.md 工作流](.agents/skills/backlog-workflow/SKILL.md)查看可开始的任务，使用仓库内的[本地技能](.agents/skills/README.md)。所有任务、决策与路线图更新都通过 CLI 完成。

```sh
pnpm --silent dlx backlog.md@1.57.4 task list -s "To Do" --ready --plain
```

UI 的组件、查询和命令用法可参考 [Effect 官方示例](https://github.com/Effect-TS/effect/tree/effect%404.2.1/ai-docs/src/90_ui) 和 [ADR 0003](docs/adr/0003-effect-ui-orpc.md)。

[开发与 CI](CONTRIBUTING.md) · [任务编排](docs/TASKS.md) · [Agent 约定](AGENTS.md) · [架构与边界](docs/ARCHITECTURE.md)
