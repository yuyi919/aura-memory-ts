# Phase 3 动力学、显著性与信念审查

TASK-4.4 复核 PR #20 至 #32。与 Phase 2 末尾的 `00ba478` 比较，阶段审查基线为 `c5ec14a`，上游固定 [739081e6](https://github.com/teolex2020/aura-memory/tree/739081e6d9c5ed3b1411f97ac27ea663be36e29f)。按维护者在 PR #3、#4 签收后授予、PR #24 复盘后重申的[连续开发条件](../REVIEW.md#维护者授权的连续开发)，本轮四项门禁全绿后可进入 Phase 4。最终提交和 CI 以本轮 PR 为准。

## 必须保持的行为

| 核查项         | 观察与防线                                                                                                                                                                                                                                                                                        |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 奇环与终止     | [裁决](../../packages/service-memory/src/belief-resolution.ts)先染色再入队，每个顶点至多入队一次。513 点链有赢家，闭合为奇环并加入所有反向重复边后，513 个见证均保留为单例，旧赢家被清除，稳定性为零。                                                                                            |
| 激活与事实时间 | 以 `validFrom ?? createdAt` 为准。28 天前生效的规则和当前事实竞争，逐日改变旧规则的 `lastActivated`，完整裁决保持相同。真正更新生效时间后胜者才改变。未来、过期、外域输入由[假设测试](../../packages/service-memory/tests/hypothesis-safety.test.ts)拦截。                                        |
| 证伪保护       | 未固定、无策略保护且强度为 0、0.01、0.75 的证伪记录连续 100 轮切换衰减开关，强度及记录均保留。同批普通低强度记录在首轮被归档。保护对象是[维护路由](../adr/0025-maintenance-decay.md)，不承诺旧频次预测、边权或其他记录不变化。另验[信念事实判定](../adr/0036-scoped-world-verdict.md)须显式撤销。 |
| 晋升拦截       | [当前快照](../../packages/service-memory/tests/dynamics-boundary.test.ts)区分基本资格与自动晋升。五次激活、强度 0.7 为基本门槛。晋入三级起检查矛盾、冲突、波动率。晋入四级还须二十次激活、强度 0.9。                                                                                              |
| Unicode 与公式 | [显著性](../adr/0030-contextual-salience.md)重生成分词表，保留参考平台单精度舍入。显式共鸣参与总分。[陈述分类](../adr/0031-explicit-claim-classification.md)检查组合字符、大小写和词边界。身份措辞只提供信号，不自动升级记忆。                                                                    |

前三行直接由[独立业务测试](../../packages/service-memory/tests/phase3-invariants.test.ts)约束。`pnpm run verify` 同时包含[安全合并](../../packages/service-memory/tests/fact-preservation.test.ts)、[重启与固定状态](../../packages/infra-storage-node/tests/fact-preservation.test.ts)、[证据与域隔离](../../packages/service-memory/tests/verdict-safety.test.ts)。原版的误合并、越域与错误公式作为[诊断](upstream-issues.md)保留，产品行为按 [ADR 0029](../adr/0029-fact-preservation.md) 独立验收。

## 证据与计数

1. `node scripts/check-anchors.mjs --upstream ../aura-memory` 核对固定提交中的 89 个文件与 803 个显式符号起点。另用 `git diff -U0 00ba478 -- 'packages/*/src/*'` 审查新增来源。独立复查 25 个手写文件中 121 个标注后，发现两处 [record.rs:L41-L65](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L41-L65) 的终点只到第 64 行，漏了 `superseded_at` 的实际声明。已同时延至第 65 行，并补 [graph.rs:L296-L304](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/graph.rs#L296-L304) 合并分支和 [belief.rs:L1379-L1405](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1379-L1405) 原版筛选入口。最终 123 条，涉及 17 个 Rust 文件、109 个不同区间。普通离线校验只能判定范围合法，语义对应由审查确认。
2. 按[生成说明](../../scripts/fixtures/README.md#phase-3-级别与记录动力学)使用 Linux x86-64、Rust 1.100.1，重放全部 15 份 Phase 3 JSON。比较两次原始输出，再格式化与仓内逐字节比较。另重建显著性 Unicode 表，交叉运行完整维护初始阶段并读回存储。时钟注入、私有函数截取与有序遍历的边界见各生成器说明。
3. 共 673 个顶层 `cases`，扣除 51 个上游观察，再加 16 个分类解析、4 个经验来源、7 个重叠度样本，合计 649 个兼容性输入。另验 10 个常量与 8 个派生区间。51 个上游观察和 5 个显著性观察单列。每次维护的内部步骤、产品测试和大规模扫描不计入 649。
4. `pnpm run build:packages` 后按[信念裁决](../../scripts/fixtures/README.md#phase-3-信念裁决)枚举 0 至 5 个顶点的 33,867 个带标记图，逐字段比较结果。[信念检查](../../scripts/fixtures/README.md#phase-3-信念检查)另验 4,096 个输入，3,144 个原版键数组顺序与 ID 不符。按 [UP-023](upstream-issues.md#up-023) 验证修正后的配对和原键集合，其余字段相等。
5. `pnpm exec vp test run phase3-invariants maintenance-decay` 定向重放门禁，`pnpm peers check`、`pnpm run verify` 和 `pnpm run status:port --files` 检查全仓。Node 26.15.0 和 Chromium 156 另重放 756 项算法与业务断言组，含上述固定输入与独立反例。浏览器结果属于本轮复核，日常验证中的隔离浏览器构建不覆盖这些逐项实跑。

## 交付范围

按首个 Phase 归组，Phase 3 为 4 个完整、4 个部分、0 个未开始。全局仍为 11 / 20 / 27。`certainty.rs`、`consolidation.rs`、`gates.rs`、`retention.rs` 有完整范围声明，其中合并的 Rust 对齐仅限显式 `compat`，运行默认 `safe`。`belief.rs`、`epistemic_runtime.rs`、`experience.rs`、`salience.rs` 保持部分覆盖。未交付全量信念库增量更新、自动写入外部经验或完整后台维护。后续概念和因果推导只能使用经授权、有效且符合准入条件的输入。
