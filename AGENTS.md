# 工程协作约定

这是 Node 26 / pnpm 12 的 TypeScript 全栈工作区。版本以 `.node-version` 和 `package.json` 为准。使用 `pnpm install --frozen-lockfile` 和项目本地 `pnpm exec vp`；下方 Vite+ 通用说明不覆盖本仓约定。

即使没有编号，规划、修复或交接前也先按[任务工作流](.agents/skills/backlog-workflow/SKILL.md)查重。有编号先查看，复用匹配任务，开工后先记录实施与验证计划。问答和只读评审不改任务。所有 Backlog 写入均用 CLI，禁止手改生成文件。交付前回读 `backlog task view TASK-N --plain`，核对生成文件的差异，报告实际编号、状态、验证结果与未完成项。CLI 失败时说明未同步项，未完成的任务保持开放。

## 按任务阅读

| 改动 | 先读 |
| --- | --- |
| 起步、端口、模板改名 | [README](README.md) |
| 构建、测试、隔离产物验证 | [CONTRIBUTING](CONTRIBUTING.md) |
| 跨包边界、增包、共享包导出 | [架构](docs/ARCHITECTURE.md) 和 [ADR 0002](docs/adr/0002-packed-shared-packages.md) |
| Aura Memory 重写路线与核心决策 | `backlog/docs/` 与 `backlog/decisions/`（与 `docs/` 重复时以 `backlog/` 为准） |
| 源码锚点、Golden Fixtures 与算法选型 | [重写工程规范](docs/REWRITE_STANDARDS.md) 和 [ADR 0005](docs/adr/0005-algorithm-library-adoption-boundaries.md) |
| Effect v4 服务子包隔离与 Forma 规范 | [ADR 0004](docs/adr/0004-forma-effect-service-isolation.md)、[Forma Skill](.agents/skills/forma/SKILL.md) 和 [2026-12-22 调研](docs/discussions/2026-12-22-forma-effektive-effect-services.md) |
| Vite+、锁文件、任务编排、CI | [Vite+ Skill](.agents/skills/vite-plus-workflow/SKILL.md) 和 [任务图](docs/TASKS.md) |
| 可选标签、向量与 RRF | [ADR 0012](docs/adr/0012-tag-jaccard.md)、[ADR 0013](docs/adr/0013-optional-embedding-fusion.md) 和[记忆服务](packages/service-memory/README.md) |
| Node 持久化与 FTS5 | [ADR 0009](docs/adr/0009-node-sqlite-fts5.md) 和 [SQLite 适配器](packages/infra-storage-node/README.md) |
| 查找、分派或交接内部任务 | [Backlog.md Skill](.agents/skills/backlog-workflow/SKILL.md) |
| 子代理分工、升级与独立复核 | [Subagent 调度](.agents/skills/subagent/SKILL.md) |
| 分诊 GitHub Issue 或审查 PR | [外环检查规则](docs/REVIEW.md) |
| 预留 Playground、oRPC 与 Schema | [ADR 0003](docs/adr/0003-effect-ui-orpc.md) 与 [本地 Skills](.agents/skills/README.md)（已装 `effect-ts`、`orpc`、`orpc-contract`） |
| 记忆交付与实现边界 | [ADR 0006](docs/adr/0006-vertical-delivery.md)、[ADR 0007](docs/adr/0007-memory-slice-runtime.md)、[ADR 0008](docs/adr/0008-lexical-default-and-storage-search.md)、[ADR 0010](docs/adr/0010-in-memory-multisignal.md)、[ADR 0011](docs/adr/0011-scoped-lexical-index.md) 和[记忆服务](packages/service-memory/README.md) |
| 核对上游问题与事实保护 | [上游问题台账](docs/references/upstream-issues.md) 和 [ADR 0029](docs/adr/0029-fact-preservation.md) |
| 记录架构取舍 | 重大选择按 [ADR 模板](docs/adr/0000-template.md)新建记录，列出候选、最终理由、证据与回退条件。探索过程可留在[讨论记录](docs/discussions/README.md) |

下方 Backlog.md 通用说明中的 `backlog` 使用仓库根的 `pnpm --silent dlx backlog.md@1.57.4`；不属于安装或构建步骤。

## 静态约定

- 每个工作区保留独立 `tsconfig.json`，按宿主区分 Node、DOM 与纯源码。跨包只用声明过的 `workspace:*` 和公开入口；不深导入、不跨包相对导入、不成环。HTTP 契约归 `packages/contract`，纯工具归 `packages/shared`，I/O 由应用持有。
- Web 用 `vp build`，Node 应用用 `vp pack`；共享包统一用自身配置的 `pack`，默认 `unbundle: true`。用 `exports.enabled` 生成出口，只在 `pack.entry` 维护公开入口，不手改产物路径。
- 从干净检出或变更构建、入口时，交接前运行 `pnpm run verify`。单独改包出口可先跑 `pnpm run build:packages`，核对并提交预期的生成清单差异。修复先写可复现的失败用例；构建变更用隔离的实际产物验收。
- 多 Agent 使用独立 worktree，不碰别人未提交的修改；不在本文件记动态任务或进度。只使用合成数据，不写凭据；未经授权不推送主分支、不部署、不发布。
- 创建或更新 PR 时，将 `pnpm --silent run status:port` 生成的 Markdown 快照原样放在描述顶部。统计口径见[重写规范](docs/REWRITE_STANDARDS.md)。PR 中的 ADR 使用仓库相对路径或 GitHub 链接。
- 无专题归属的纯引用文档统一放入 `docs/references/`。
- 交接说明改动、实际运行的验证及结果、未验证项。架构改动附候选、实证和回滚条件。

<!--VITE PLUS START-->

# Using Vite+, the Unified Toolchain for the Web

This project is using Vite+, a unified toolchain built on top of Vite, Rolldown, Vitest, tsdown, Oxlint, Oxfmt, and Vite Task. Vite+ wraps runtime management, package management, and frontend tooling in a single global CLI called `vp`. Vite+ is distinct from Vite, and it invokes Vite through `vp dev` and `vp build`. Run `vp help` to print a list of commands and `vp <command> --help` for information about a specific command.

Docs are local at `node_modules/vite-plus/docs` or online at https://viteplus.dev/guide/.

## Built-in Commands vs Scripts

`vp <name>` runs a built-in command. `vp run <name>` runs a `package.json` script or a `vite.config.ts` task. Scripts cannot overwrite built-ins, so `vp dev` and `vp run dev` may do different things. Check `package.json` and `vite.config.ts` first, and run `vp run <name>` when the project defines a script or task with that name.

## Running Scripts

Run TypeScript and JavaScript files with `vpx <file>`, for example `vpx ./scripts/seed.ts --dry-run`. It handles enums, decorators, JSX, and tsconfig `paths`, so do not add `tsx` or `ts-node` to run scripts. `vpx --watch <file>` reruns the file when a file it uses changes, in place of `tsx watch`. `vp node <file>` runs plain Node.js.

## Tool Versions

Run `vp toolchain` to show versions and relationships in the active Vite+
release. Add a tool name to select part of the graph. For example, run
`vp toolchain vite`. Use `--global` to ignore the local `vite-plus` package. Use
`vp why <package>` to show the package-manager dependency graph.

## Review Checklist

- [ ] Run `vp install` after pulling remote changes and before getting started.
- [ ] Run `vp check` and `vp test` to format, lint, type check and test changes.
- [ ] Check if there are `vite.config.ts` tasks or `package.json` scripts necessary for validation, run via `vp run <script>`.
- [ ] If setup, runtime, or package-manager behavior looks wrong, run `vp env doctor` and include its output when asking for help.

<!--VITE PLUS END-->

<!-- BACKLOG.MD GUIDELINES START -->
<!-- backlog.md-instructions-version: 1.57.4 -->
<CRITICAL_INSTRUCTION>

## Backlog.md Workflow

This project uses Backlog.md for task and project management.

**At the beginning of each conversation in this project, run `backlog instructions overview` before answering or taking action. Re-read it only if you have not read it yet in the current conversation.**

Use the overview to decide whether to search, read, create, or update Backlog tasks.

Before task lifecycle actions, read the matching detailed guide:
- `backlog instructions task-creation` before creating or splitting tasks
- `backlog instructions task-execution` before planning, changing status or assignee, adding a plan or implementation notes, or implementing task work
- `backlog instructions task-finalization` before checking acceptance criteria, writing final summaries, or moving tasks to terminal statuses

Use `backlog <command> --help` before running unfamiliar commands. Help shows options, fields, and examples.

Do not edit Backlog task, draft, document, decision, or milestone markdown files directly. Use the `backlog` CLI so metadata, relationships, and history stay consistent.

</CRITICAL_INSTRUCTION>
<!-- BACKLOG.MD GUIDELINES END -->
