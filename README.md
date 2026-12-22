# Full-stack TypeScript Workspace Starter

一个可直接运行的 Web + Node 全栈工作区。Todo 示例使用 Effect 4 的内置 UI 和 oRPC v2，通过共享契约调用 Node 服务；开发走 Vite 代理，生产由 Node 同源提供页面、静态资源和 API。

| 工作区              | 负责什么                        | 制品                             |
| ------------------- | ------------------------------- | -------------------------------- |
| `apps/web`          | 浏览器 UI、HTTP 调用与失败状态  | `vp build` → `dist/`             |
| `apps/server`       | Node HTTP API 与静态资源服务    | `vp pack` → `dist/server.mjs`    |
| `packages/contract` | 共享路径、类型、运行时 DTO 解码 | `vp pack` + `unbundle` → `dist/` |
| `packages/shared`   | 与宿主无关的纯函数              | `vp pack` + `unbundle` → `dist/` |

使用 `.node-version` 固定的 Node 26 和 `package.json` 固定的 pnpm。

```sh
pnpm install --frozen-lockfile
pnpm run dev
```

开发先 pack 两个库，再启动应用与库监听。打开 <http://127.0.0.1:5173>，新增任务后刷新页面，确认它仍在列表中。改名、勾选完成，切换 Active 和 Completed 验证筛选，再删除任务。开发服务器通过代理访问 3001 端口的 `/api/rpc`。

任务保存在 Node 服务实例的内存中，所有访问者共享。服务重启（包括开发时服务端热重启）会恢复四条示例任务。可在浏览器开发者工具中阻止 `*/api/rpc/list` 后刷新页面，解除阻止并点击 Try again 验证恢复。

运行 `pnpm run verify` 执行自动检查。单独验证生产制品前先停止开发服务，释放 3001 端口。

```sh
pnpm run build
pnpm run test:packages
pnpm run test:production
pnpm run start
```

打开 <http://127.0.0.1:3001>。可只部署两份 `dist/` 并保留 `apps/{web,server}/dist/` 的相对位置，由 Node 启动 Server；模板只绑定本机，不含 TLS、认证、数据库、部署或生产运维配置。

从模板创建项目后，同步替换清单包名、内部依赖键、源码 import 和 Server 的 pack 匹配；不要手改 lockfile。用固定 pnpm 执行 `pnpm install --lockfile-only` 后，重跑 [开发门禁](CONTRIBUTING.md)。许可证由新项目维护者决定。

模板已包含 [Backlog.md 工作流](.agents/skills/backlog-workflow/SKILL.md) 和示例任务记录。创建项目后，在仓库根用实际项目名替换下方的 `My Project`，无需重新初始化。

```sh
pnpm --silent dlx backlog.md@1.57.4 config set projectName "My Project"
pnpm --silent dlx backlog.md@1.57.4 config get projectName
```

## 可选的 Agent 技能

从 [workflow-skills](https://github.com/yuyi919/workflow-skills) 安装到 Codex 用户目录，跨项目复用。应用构建和运行不依赖这些技能。

```sh
npx skills add yuyi919/workflow-skills -g -a codex --skill effect-ts orpc orpc-contract -y
npx skills update
```

UI 的组件、查询和命令用法可参考 [Effect 官方示例](https://github.com/Effect-TS/effect/tree/effect%404.2.1/ai-docs/src/90_ui) 和 [ADR 0003](docs/adr/0003-effect-ui-orpc.md)。

[开发与 CI](CONTRIBUTING.md) · [任务编排](docs/TASKS.md) · [Agent 约定](AGENTS.md) · [架构与边界](docs/ARCHITECTURE.md)
