# 工作区任务编排

每个应用和包在各自的 `vite.config.ts` 声明 `build:unit`。Vite Task 按 workspace dependencies 解析 `dependsOn`。只构建 Web 时，先 pack `contract` 和 `shared`，跳过 Server、记忆服务和 Forma 试验包。

```text
contract build:unit ─┬─> web build:unit    (vp build)
shared   build:unit ─┴─> server build:unit (vp pack)
shared   build:unit ──> service-memory build:unit ──> infra-storage-node build:unit (vp pack)
service-forma-spike build:unit             (check:generated → vp pack)

build:workspace  ──> check:workspace ──┐
                 ├─> test:workspace ───┼─> verify:workspace (启动、请求、关闭)
                 └─> smoke:packages ────┘
```

全量验证包含七个 `build:unit`。两个应用都等待两个共享库，记忆服务依赖 `shared` 的 UTF-8 编码，等待其产物就绪。记忆服务与试验包分别校验生成物并打包。SQLite 宿主包等待记忆服务产物，Web 的任务图不包含该宿主包。构建结束后，静态检查、测试与共享包消费验证可并行执行。CI 先检查 peer，再运行 `pnpm run verify` 并检查生成的包清单。`smoke:packages` 验证 `contract`、`shared`、`service-memory`、`infra-storage-node` 的无源码消费和记忆示例的浏览器打包。试验包的独立消费需在构建后另跑。

在 `pnpm run verify` 的 13 个任务中，下列检查随已有任务一起执行。

- `test:workspace` 的[锚点测试](../tests/anchors.test.ts)按固定上游提交和 89 文件清单检查手写模块的 `@aura-source` 及[已登记的 Rust 夹具](../scripts/fixtures/README.md)。跳过生成目录和 `index` 出口。检查范围合法性，语义仍需[核对上游](REWRITE_STANDARDS.md)。
- [工作区测试](../tests/workspace.test.ts)扫描各包 `src` 的 `.ts`、`.tsx`、`.mts`，解析静态导入、再导出、类型导入、动态导入与 `require`。拒绝无法静态识别的动态目标、跨包相对路径、未声明依赖、私有入口、禁止的服务或 Node 依赖。单独检查清单依赖环、记忆示例的公开入口及核心反向引用。
- [词法对照](../packages/service-memory/tests/lexical-quality.test.ts)和[三路对照](../packages/service-memory/tests/multisignal-quality.test.ts)经打包产物重放同一题集，验证 Rust 真值、相关性指标和行为差异。[下推反例](../packages/service-memory/tests/retrieval.test.ts)单独验证查询和错误边界。
- `smoke:packages` 从打包产物独立消费，构建包含三种检索 Layer 的浏览器入口，拒绝打包时解析到的 Node 内置模块，并用 Node 检查输出脚本语法。真实浏览器实跑另验。

| 需要什么                    | 命令                                                                               |
| --------------------------- | ---------------------------------------------------------------------------------- |
| 完整生产验收                | `pnpm run verify`                                                                  |
| 构建并运行记忆服务示例      | `pnpm run demo:memory`                                                             |
| 生成按 Phase 分组的移植快照 | `pnpm run status:port`                                                             |
| 查看多文档检索质量对照      | `pnpm run eval:lexical`、`pnpm run eval:multisignal`                               |
| 验证独立 Forma 制品         | `pnpm --dir packages/service-forma-spike run smoke`                                |
| 只构建 Web 和它需要的库     | `pnpm exec vp run '@aura-memory/web#build:unit'`                                   |
| 构建 shared 和它的使用方    | `pnpm exec vp run --filter '...{./packages/shared}' --fail-if-no-match build:unit` |
| 查看完整验证计划            | `pnpm exec vp run --dry-run --json verify:workspace`                               |
| 查看单次缓存细节            | `pnpm exec vp run --last-details`                                                  |

`vp run --json` 列静态任务，`--dry-run --json` 列具体计划和依赖边。仓库的测试会断言直接目标只包含相应的三个任务，以及全量验收的等待关系。固定版本 Vite+ 1.10.0 没有 Turbo 的 `--affected` / `[ref]` Git 选择；CI 不因本地可以指定包而减少覆盖。

## 为什么默认不启用任务输出缓存

先用真实构建确认任务边界。模板的 Web 构建很轻，默认保持双平台冷验，不归档、不启用远程缓存。依赖安装的 pnpm 缓存不是制品缓存。

Web 的任务提供了限定工作区 lockfile、Node pin 和 `dist` 的本地候选策略。支持 Vite Task 文件追踪的环境可以显式运行：

```text
pnpm exec vp run --cache --remote-cache off '@aura-memory/web#build:unit'
```

在模板固定版本上实测 Ubuntu 与 Windows：冷跑 miss、再次运行 hit、删除 Web 的 dist 后逐文件哈希恢复一致；分别改变 Vite 环境变量、共享库构建结果和锁文件，都令 Web 重新构建。两次单轮样本的整个目标命令（包括仍会重跑的库）冷跑约 2.16–2.29 秒，热跑约 1.39–1.46 秒；这不是长期基准，也没测跨机器共享。

缓存选项不会强制重放标为 `cache: false` 的 pack、watch 和验证步骤。尤其不能让缓存掩盖 pack 自动更新清单的验证。第一次把同样策略用于真实应用时，按 [仓内 Skill 的实验清单](../.agents/skills/vite-plus-workflow/references/task-orchestration.md) 验证删除产物后的恢复、源文件/依赖/环境/锁文件失效和实际收益，再决定是否启用。运行环境无法启用文件追踪时，使用默认无缓存工作流，而不是放松沙箱隔离。

参考：[Vite Task Run](https://viteplus.dev/guide/run)、[任务缓存](https://viteplus.dev/guide/cache)、[自动追踪](https://viteplus.dev/guide/automatic-data-tracking)。
