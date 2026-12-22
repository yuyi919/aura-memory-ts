# Full-stack TypeScript Workspace Starter

一个可直接运行的 Web + Node 全栈工作区。浏览器表单真实调用 Node HTTP API；开发走 Vite 代理，生产由 Node 同源提供页面、静态资源和 API。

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

开发先 pack 两个库，再启动应用与库监听。打开 <http://127.0.0.1:5173>，提交一个名字，验证页面显示真实 API 响应。Server 开发端口为 3001。生产验证：

```sh
pnpm run build
pnpm run test:packages
pnpm run test:production
pnpm run start
```

打开 <http://127.0.0.1:3001>。可只部署两份 `dist/` 并保留 `apps/{web,server}/dist/` 的相对位置，由 Node 启动 Server；模板只绑定本机，不含 TLS、认证、数据库、部署或生产运维配置。

从模板创建项目后，同步替换清单包名、内部依赖键、源码 import 和 Server 的 pack 匹配；不要手改 lockfile。用固定 pnpm 执行 `pnpm install --lockfile-only` 后，重跑 [开发门禁](CONTRIBUTING.md)。许可证由新项目维护者决定。

模板已包含 [Backlog.md 工作流](.agents/skills/backlog-workflow/SKILL.md) 和空看板。创建项目后，在仓库根用实际项目名替换下方的 `My Project`，无需重新初始化。

```sh
pnpm --silent dlx backlog.md@1.57.4 config set projectName "My Project"
pnpm --silent dlx backlog.md@1.57.4 config get projectName
```

[开发与 CI](CONTRIBUTING.md) · [任务编排](docs/TASKS.md) · [Agent 约定](AGENTS.md) · [架构与边界](docs/ARCHITECTURE.md)
