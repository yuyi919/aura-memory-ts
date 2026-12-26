# ADR 0057 · 同一授权窗口的跨主题洞察与配对上限

状态：采纳

## 背景与约束

TASK-5.27 接续 [ADR 0055](0055-record-health-insights.md) 和 [ADR 0056](0056-relationship-insights.md)。[insights.rs:L51-L89](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L51-L89) 的最后五项检测包括意外关联、趋势、知识缺口、偏好与决策提示。哈希表顺序会改变结论，决策与簇的两两扫描也可能让结果量超过窗口大小。按 [ADR 0029](0029-fact-preservation.md) 区分原始行为与可采纳的产品证据。

## 候选与取舍

- 仅按 ID 排序再选择第一条边容易复现，却仍会忽略因果证据。合并双向类型和权重又可能拼出从未存在的强关联。选择先看双侧因果，再按实际方向取合格证据。
- 知识缺口关注连接数量。只计一个方向会漏计，简单相加则重复计算镜像。用无向邻接索引保留最大强度，代价是无法在缺口报告里区分传播方向。
- 全枚举可能导致平方级输出。统一上限容易让先执行的检测器耗尽名额。选择三个独立的候选对上限，公开截断状态。代价是大窗口后段的候选可能被遗漏。

## 决策与非目标

- [两个入口](../../packages/service-memory/src/insight-cross.ts)共享一次 `InsightWindow` 校验。`detectCrossDomainInsights` 只执行最后一阶段，`detectInsights` 按健康、关系、跨主题依次汇总。跨主题仍要求同一授权命名空间，复用显式时刻、普通数据及 UTF-8 排序。所有结果只作提示，不执行维护。
- [配对逻辑](../../packages/service-memory/src/insight-pairs.ts)按 [record.rs:L265-L280](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L265-L280) 计算重要性，连接数只含窗口内不同的其他目标。按 [UP-072](../references/upstream-issues.md#up-072)、[UP-073](../references/upstream-issues.md#up-073) 排除任一方向的因果关系，其他类型只接受原注释三类。两端存活且重要性 ≥ 0.3，边权 ≥ 0.6，标签 Jaccard < 0.2。按无向端点排序，报告保留所选边的实际起点。缺标记的旧数据可能少报。
- [insights.rs:L520-L567](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L520-L567) 保留速度 ≥ 2、距激活不足三天且存活的记录。[UP-075](../references/upstream-issues.md#up-075) 同速时按 ID 排序。速度显示一位小数，权重和重叠度两位，正中值取偶。[insights.rs:L658-L698](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L658-L698) 每个偏好以首个有效标签或 `general` 分组，至少两条。
- [UP-074](../references/upstream-issues.md#up-074) 每个主题簇至少三名存活成员。两簇不能相交。遍历较小簇的邻接表，统计不同跨簇端点对，遇到第二对即停止。只对零或一对报告缺口。[UP-076](../references/upstream-issues.md#up-076) 的两簇分别达到三人已经蕴含至少九种可能连接，无需对成员数相乘并窄化到 32 位。
- [insights.rs:L700-L786](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L700-L786) 对存活决策按标签建倒排表，每个右端按原标签顺序访问已见的左端并去重。按 [UP-067](../references/upstream-issues.md#up-067) 共享标签只列一次。Jaccard ≥ 0.3 即提示。双空集按原版取 1，因此无标签决策也可能误报。保留原版 40/50 个 Unicode 标量的截断规则。
- `InsightReport` 的 `serendipity`、`knowledgeGaps`、`decisions` 分别计合格强边对、达到规模的簇对、共享标签或均无标签的决策对。每项在相似度或成员检查前计数，最多 5,000 对，出现第 5,001 对才标 `complete=false`。`checked` 不等于命中数。按输入建立索引需与记录、标签、连接总量成正比的空间，排序、单对成员扫描、文案长度与输出成本另计。没有保证固定耗时，也没有截断另外两阶段。

## 可重复证据

基线 `549301b`。按[重放步骤](../../scripts/fixtures/README.md#phase-4-跨主题洞察)在 `739081e6` 临时归档只为 `record.rs` 固定时钟。Rust 1.100.1 的 1/4 线程输出一致。[56 组跨主题、5 组三阶段](../../packages/service-memory/tests/insight-cross.test.ts)共 207 条输入、59 项输出。可交换端点只接受实际观测到的约定顺序。另存 12 组原始诊断，每组 256 次。再用[完整原版检测器](../../scripts/fixtures/README.md#断开簇的成员数边界)验证两个断开簇各 65,535、65,536、65,537 人时的报告数是 1、0、1。在 TS 直接以邻接索引测试三组均为 1。两类诊断都不混入零偏差统计。

`pnpm exec vp test run insight policy concept` 与 `pnpm run verify`。在 Node 26.15、Chromium 156 重放[产品不变量](../../packages/service-memory/tests/insight-cross-safety.test.ts)，包括 1,100 条不相关和高扇出窗口、正好 5,000 对、输入倒序、因果覆盖和单向桥。未评估真实冲突准确率、历史类型缺失比例或完整生产库延迟。

## 回滚与复查条件

可停用跨主题与总入口，保留健康及关系检测。若需要消除无标签决策误报、增加分页或改变候选顺序，先比较截断率、覆盖及稳定性，再更新证据与契约。
