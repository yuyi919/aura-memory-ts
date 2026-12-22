# 验证器与证据范围

在仓库根使用固定版本，按 [CONTRIBUTING](../../../../CONTRIBUTING.md) 准备依赖。
依赖共享包制品的测试先执行 `pnpm run build`，仅共享包可用 `pnpm run build:packages`。
构建可能更新包清单，交有写权限的执行者。记录退出码、收集数量、失败及跳过项。

| 目标 | 命令 | 能证明什么及缺口 |
| --- | --- | --- |
| 静态约束 | `pnpm exec vp check`，格式阻断时另跑 `pnpm exec vp lint --type-aware --type-check` | 检查格式、lint、类型。不能证明错误分支或源语义 |
| 字节与标签 | `pnpm exec vp test run packages/shared/tests/utf8.test.ts packages/shared/tests/label.test.ts` | 核对已列编码和规范化用例，未覆盖的输入须补反例 |
| 契约与 HTTP | `pnpm exec vp test run packages/contract/tests/todo.test.ts apps/server/tests/http.test.ts` | 对照 Schema 与实际客户端请求，逐条确认目标错误有断言 |
| 包与任务图 | `pnpm exec vp test run tests/workspace.test.ts tests/task-plan.test.ts` | 检查依赖、宿主、循环和构建选择，不证明算法正确 |
| 文档 | `pnpm exec vp test run tests/docs-drift.test.ts`，`pnpm exec vp fmt --check` | 前者只覆盖列举文档及入口。格式配置排除技能目录与主索引，单独核验新技能的 YAML 和链接 |
| 源码锚点 | `node scripts/check-anchors.mjs` | 仅扫描脚本指定算法目录中非生成、非入口文件的匹配导出。无目标时跳过，不能验证 Rust 行号或数值等价 |
| 制品 | 构建后依次 `pnpm run test:packages`、`pnpm run test:production` | 验证脱离源码的导出、声明与生产 Web/API 错误路径。先停开发服务，视觉另验 |
| CI | `pnpm peers check` → `pnpm run verify` → `git diff --exit-code -- packages` | 按 [CI](../../../../.github/workflows/check.yml) 检查依赖、构建、静态、测试与制品，再查包漂移。中断后单跑的结果单列 |

当前没有已接入的 Forma MCP 语义验证器或 Golden Fixtures 对照运行器。
遇到移植任务先确认基线源码、样本与能失败的断言，缺任一项交 L1 定约。
