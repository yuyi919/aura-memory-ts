# Phase 4 高阶认知与有界重排审查

TASK-5.5 覆盖 PR #34 至 #81，[阶段起点](https://github.com/yuyi919/aura-memory-ts/commit/7db8198) 到 [功能基线](https://github.com/yuyi919/aura-memory-ts/commit/44083d6)。固定上游 [739081e6](https://github.com/teolex2020/aura-memory/tree/739081e6d9c5ed3b1411f97ac27ea663be36e29f)。按维护者在 PR #3、#4 签收后授权、PR #24 复盘后再次确认的[连续开发条件](../REVIEW.md#维护者授权的连续开发)，本轮本地、双平台 CI、Rust 对照、独立 High 和进度快照全部满足后，可进入 Phase 5。最终提交与检查记录见本轮 PR。

## 维护链路与规模

[集成测试](../../packages/service-memory/tests/phase4-invariants.test.ts) 从实际 `previewMaintenance` 入口运行 Forma 和 Effect，开启衰减、反思、洞察、去重、合成与归档。使用同域记录，每八条形成一个信念。所有记录带重复公共标签，记录数与两类同标签归档规则数相同。先跑一轮，再从同一份历史分别按正序和逆序重放第二轮。完整报告一致，原始输入和前轮未变，输出嵌套字段只读。1,024 条进入日常验证，2,048 条在 Node 另测。

| 第二轮输入 | 信念和合格种子 | 时间配对检查 | 收录时间边 | 省略时间边 | 概念比较 | 去重候选计数 | 删除 |
| ---------- | -------------: | -----------: | ---------: | ---------: | -------: | -----------: | ---: |
| 1,024      |            128 |       16,248 |      5,000 |     11,248 |    3,160 |       30,088 |    0 |
| 2,048      |            256 |       32,632 |      5,000 |     27,632 |    3,160 |       64,010 |    0 |

- [概念](../../packages/service-memory/tests/concept-safety.test.ts) 先筛胜者。首轮稳定度不足，第二轮每个语义分区最多 80 个种子，即 3,160 对。上表只有一个语义分区。双分区测试的 166 个合格种子截去 6 个，比较 6,320 对。
- [因果](../../packages/service-memory/tests/causal-edge-safety.test.ts) 按时间、UTF-8 ID 排序，每条最多检查后面 16 条。同一时窗内共 `16N − 136` 对。单域边预算 5,000，显式边优先。显式断言本身超限就拒绝整批。省略的时间边单独计数，不保证全图覆盖。
- [策略](../adr/0084-atomic-policy-retractions.md) 先验证前轮纠正，再做发现和反馈。另用 1,024 条输入、256 个提示测量，撤回 16 个时策略读取从 18 次降为 3 次。来源不截断，首轮仍有 131,584 个引用。[洞察](../adr/0057-cross-domain-insights.md) 使用授权的当前快照，模板建议和纠正不自行写回、请求模型或执行外部操作。
- [维护去重](../adr/0081-bounded-maintenance-pairs.md) 统计候选重数，完整配对数不等于实际比较次数。[信念聚类](../adr/0082-bounded-claim-postings.md) 保留跨块连接。两者在高重叠输入超出工作预算时均拒绝给出部分结果。[归档](../adr/0083-ordered-archival-quotas.md) 逐标签推进但保留年龄规则的顺序。预算保护的是指定步骤。稠密输入和显式输出本身仍可能很大，这些实验不能推导任意输入的线性总耗时。

## 四层召回与业务保护

- 按 [recall_service.rs:L179-L199](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall_service.rs#L179-L199) 依次施加信念、概念、因果、策略层。乘数偏差分别最多 5%、4%、3%、2%。每层以自己的输入页为基准，单条最多移动两位，不保证四层累积位移也在两位内。页长不足 4、请求 K 大于 20 或该层无覆盖时跳过。[信号对照](../../packages/service-memory/tests/rerank-signals.test.ts) 和[实际召回](../../packages/service-memory/tests/recall-stack.test.ts) 覆盖 16 种开关及全关基线。
- [UP-135](upstream-issues.md#up-135) 的[全排列门禁](../../packages/service-memory/tests/bounded-order.test.ts) 枚举 4 至 8 项共 46,224 页。13,460 页原版合规，次序完全相同。其余 32,764 页保留原始结果，另验 TS 位移与成员守恒。枚举分布不能当作线上超限率。
- 按 [ADR 0029](../adr/0029-fact-preservation.md) 分离原始诊断与业务正确性。保留[安全合并](../../packages/service-memory/tests/fact-preservation.test.ts)、[重启固定状态](../../packages/infra-storage-node/tests/fact-preservation.test.ts)、[证伪与激活](../../packages/service-memory/tests/recall-admission.test.ts)、[整批撤回](../../packages/service-memory/tests/policy-batch.test.ts)和[完成时间缺失](../../packages/service-memory/tests/maintenance-archival-safety.test.ts)等独立约束。诊断原样保留在[问题台账](upstream-issues.md)。

## 证据与口径

1. `node scripts/check-anchors.mjs --upstream ../aura-memory` 核对固定版本的 89 个文件、803 个符号起点和 129 个手写源文件。以 `git diff -U0 7db8198 -- 'packages/*/src/*'` 检查新增来源。阶段复查前 493 条，补正 17 个文件后共 522 条，分布于 80 个 TS 文件、30 个 Rust 文件的 465 个不同区间。例子包括 [background_brain.rs:L811-L814](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L811-L814) 的冲突判断、[semantic/temporal.rs:L270-L273](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/temporal.rs#L270-L273) 的模式数、[learner.rs:L249-L264](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L249-L264) 的有序共现计数和 [cortex.rs:L40-L42](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/cortex.rs#L40-L42) 的容量。自动校验只保证符号和范围，语义对应另靠源码审查。
2. 按[生成说明](../../scripts/fixtures/README.md#phase-4-概念发现)在 Linux x86-64、Rust 1.100.1 重放 Phase 4 全部 85 份 JSON。PR #79 末的 83 份在六个独立源码目录与编译目标重放，分别为 67 份原库加示例、4 份记录时钟、7 份信念时钟、1 份生命周期、2 份发现后处理和 2 份维护全周期。再重放[归档](../../scripts/fixtures/README.md#phase-4-重叠归档规则)与[策略](../../scripts/fixtures/README.md#phase-4-批量撤回)各一份。每份先比较 1、4 线程的原始输出，再用 `pnpm exec vp fmt --stdin-filepath` 格式化并与仓库文件逐字节比较。截取私有逻辑、固定时间、稳定遍历、特定可见性或 release 构建均按各自说明执行。
3. 顶层 `cases` 共 2,022 条。移出 227 条带问题编号的观察、5 组全排列和 [`switches-off`](../adr/0072-maintenance-cycle.md) 的当日逾期反例。加入 `neighbor-mass.series` 的 22 组、`insight-cross.all` 的 5 组和 `claim-pressure.bridges` 的 2 组，共 **1,818 组兼容对照**。按各自定义的投影比较。另计 **388 组观察或修正**，即所有数组中 387 条带问题编号的样本与上述当日反例。436 条词表记录、全排列展开、重复运行和内部步骤不并入兼容数。
4. `pnpm exec vp test run phase4-invariants bounded-order rerank recall-stack recall-admission maintenance-cycle upstream-issues` 定向核对。`pnpm peers check`、`pnpm run verify`、`pnpm run status:port --files` 检查全仓。另以 Node 26.15.0 和 Chromium 156.0.8078.79 各重放 2,632 项断言组，公开调用使用构建产物，内部测试保留源码入口。临时浏览器脚本在 Vite+ 上按 ES2023 构建，经本地 HTTP 运行，不计作双平台 CI 中的浏览器实测。

## 放行范围

`status:port` 按 doc-1 首个阶段统计，Phase 4 为 2 / 13 / 0。`insights.rs` 和 `neighbor_mass.rs` 已声明完整范围，其余 13 个只计部分覆盖。相对 Phase 3 收口，全局从 11 / 20 / 27 变为 14 / 31 / 13。保留单域授权、无后台自动写回、无新增宿主依赖的边界。下一阶段先核对双时态证据和决策回放，再接损失感知上下文及版本化存储。运行时新依赖、物理拆包、公开契约的大幅变动仍需单独决策。
