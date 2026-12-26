# ADR 0034 · 用明确的矛盾边裁决单个信念

状态：采纳

## 背景与约束

TASK-4.17 承接 [ADR 0033](0033-hypothesis-scoring.md)。在同域同一观察时点内，调用方提供已授权且属于同一信念的证据。[belief.rs:L29-L36](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L29-L36) 要求无法分成一场二元竞争时保留每条证据。[belief.rs:L168-L182](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L168-L182) 区分共识和外部证伪。这里仅计算共识。

## 候选与取舍

- 原始关系名支持任意文本，子串判断会把 `non_conflicting` 计成矛盾。接收明确的端点对，使语义判断留在调用方。[UP-019](../references/upstream-issues.md#up-019) 保留原始关系对照。
- 直接把冲突度高的记录全部归入同一侧会给无方向证据强加立场。使用 [belief.rs:L1641-L1817](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1641-L1817) 的无向图和 BFS 二染色。两个不相连的争议各自保留分区，整体未决。
- 持有完整信念引擎可以自动维持历史，也会带入候选筛选、时钟和持久化。本切片只读计算，前一赢家显式传入。空组按新建信念归零，避免 [UP-020](../references/upstream-issues.md#up-020) 中历史统计残留。

## 决策与非目标

- [`resolveBelief`](../../packages/service-memory/src/belief-resolution.ts) 使用单模块 Forma 类型和共享的假设校验。显式边去重，无方向，不接受缺失端点或自环。以每个分量 UTF-8 最小的记录 ID 为起点，起点在 `opposingIds` 中才从反方开始。奇环所在分量逐条保留。奇环、多分量或另带孤点都强制未决。
- 没有边时按 `semantic_type == "contradiction"` 对应的 `opposingIds` 拆分。若也没有该标记，任一记录的冲突量大于支持量则逐条保留，多条时未决。其余合为一个假设。空组不打分。
- 按 [belief.rs:L456-L524](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L456-L524) 与 [belief.rs:L1578-L1583](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1578-L1583) 逐步单精度计算。第一名对第二名加 `1e-6` 后的比值小于 `1.15`，且绝对差小于 `0.10` 时未决。并列保留原分区顺序，未决仍展示第一名的分数和置信度。总支持和冲突量按分区顺序累加。
- 只有 `singleton` 和 `resolved` 返回赢家。同一赢家稳定性加一，更替从 1 开始，未决或空组为 0。`previous` 由调用方保证是紧邻上次的真实结果，检查域、信念、假设 ID 格式和正整数次数。单精度计数在 `2^24` 饱和。
- 不执行 [belief.rs:L1518-L1545](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1518-L1545) 的自动选组、存储、反馈或事实判定。保留 `belief.rs` 的 `partial/temp`。不增加依赖、物理包或公开服务要求。

## 可重复证据

基线 `6d27793`，上游 `739081e6d9c5ed3b1411f97ac27ea663be36e29f`。按[复现说明](../../scripts/fixtures/README.md#phase-3-信念裁决)用 Linux x86-64、Rust 1.100.1 分别以 1 和 4 线程生成 32 组样本，包含 76 条证据与 65 个假设。比值等于单精度阈值、奇环带尾、隔离点、空组和连续胜出均有样本。额外枚举 33,867 种小图与语义标记组合，严格比较完整输出。该扫描不覆盖所有分数与历史。

`pnpm exec vp test run resolution hypothesis upstream-issues` 复验原型排序、分数和[独立业务检查](../../packages/service-memory/tests/resolution-safety.test.ts)。Node 26.15.0 与 Chromium 156 各执行 32 组标准样本及 8 项业务检查。`pnpm run verify` 包含隔离消费、类型约束、浏览器构建和文档校验。尚未评估真实语料的分组或事实准确率。

## 回滚与复查条件

若上游改变阈值、关系语义或状态定义，先重放现有图和边界样本。无法确认输入拓扑、证据范围或前次结果来源时暂停该入口，保留证据供核查，不据此产生写入或修改事实。
