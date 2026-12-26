# ADR 0047 · 因果强度按真实边计时，按唯一效果计票

状态：采纳

## 背景与约束

[ADR 0046](0046-causal-evidence.md) 规定晋级与标签边界。现在需要从一组有出处的同域支持边构造判断所需的统计量。上游 [causal.rs:L1155-L1277](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1155-L1277) 使用四项加权和。低层数值仍按 f32 对齐，[ADR 0029](0029-fact-preservation.md) 允许在原始证据充分时修正破坏事实的高层行为。

## 候选与取舍

- 保留原版的全配对计时会把不存在的连接计入方向比例。只按端点 ID 聚合也会丢失显式支持与自然时间支持的区别。
- 让每条边贡献一次完整效果信号会放大多个原因共享的同一条效果记录。用标签拼接形成签名又会掩盖不同结果。
- 选择逐边计数和计时，逐个唯一效果计算信号与稳定性。固定累加顺序可重放临界状态。单独保留原版误差观测，不添加复现这些问题的运行时选项。

## 决策与非目标

- [`scoreCausalPattern`](../../packages/service-memory/src/causal-score.ts) 接收同一命名空间的完整可见记录快照、一个模式的支持边及同因其他结果的显式竞争数和种类数。调用者负责授权、可见性、分组与竞争计数的来源。边和记录列表要求连续的自有数据元素，输入在采集期间应保持稳定。ID 非空、无 NUL、唯一。拒绝跨域、缺端点、重复有向对、自环、两端复用同一条记录、无支持或总边数超 5,000 的组。
- [causal.rs:L1163-L1185](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1163-L1185) 的提升度以边数除以唯一原因数，再除以效果记录占域内记录的比例。封顶 5 后除以 5，按原顺序逐步舍入。单个原因可以有多条边，第一项可大于 1，因此只能视为启发式得分。增减同域的其他记录会改变基准率。
- [causal.rs:L913-L935](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L913-L935) 的自然时间边须有 `0 < 效果时间 − 原因时间 ≤ 604800` 秒。Unix 时间为非负有限秒数，按效果时间除以 86,400 向下取整，桶号须为安全整数。只算自然时间边的桶。[UP-042](../references/upstream-issues.md#up-042) 将时间一致性修正为实际支持边中严格正序的比例。原显式方向下限仍为 f32 的 0.6，要求两条显式边，或 `ExplicitTrusted` 中有显式边且总支持至少两条。此下限是方向先验，即使显式链接时间反向也可能生效。
- 同一效果的信号只按 [ADR 0045](0045-outcome-signals.md) 累计一次。[UP-043](../references/upstream-issues.md#up-043) 使用分类型的结构化签名，标签按 ASCII 小写、去重、UTF-8 排序，无标签时取语义类型原值与 ASCII 小写正文。仍沿用上游的粗粒度判断，相同标签不代表同一事实。
- [UP-044](../references/upstream-issues.md#up-044) 规定先按效果 ID 的 UTF-8 升序排列，再按 [causal.rs:L1240-L1255](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1240-L1255) 计算总体标准差与均值之比。稳定性为 1 减此比值，下限 0。效果不足两条或均值为零时为 0.5。权重输入限于 `[0,1]`。
- [causal.rs:L1257-L1277](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1257-L1277) 的支持分使用 `log2(n+1) / log2(21)`，20 条起为 1。归一化提升度、时间一致性、稳定性和支持分权重依次为 0.35、0.30、0.20、0.15。按 f32 依次乘加。[UP-040](../references/upstream-issues.md#up-040) 使各模式单边统一使用归一化提升度乘 0.3，拒绝晋级。返回证据和门控结果，不触发建议或召回。
- 单组扫描记录和边，按唯一效果排序，标签在各自记录内排序，不构造全配对矩阵。后续发现可为一域建立一次索引，按分组复用。尚未自动挖掘、校验完整域的总预算或持久化，`causal.rs` 仍为 `partial/temp`。

## 可重复证据

- [固定重放](../../scripts/fixtures/README.md#phase-4-因果强度)在 Linux、Rust 1.100.1、`739081e6` 的 1 与 4 线程结果一致。38 组按效果 ID 排序的原始评分对照，四项 f32 结果、签名数和正负信号相同。另存 6 组公开发现观测和 1 组顺序实验。64 个独立进程每个做 256 次发现，均复现两种状态。
- `pnpm exec vp test run causal outcome` 和 `pnpm run verify`。Node 26.15、Chromium 156 核对[分数及反例](../../packages/service-memory/tests/causal-score.test.ts)、[六种排列](../../packages/service-memory/tests/causal-order.test.ts)和[业务不变量](../../packages/service-memory/tests/causal-score-safety.test.ts)。覆盖 f32 临界值、Unicode 排序、24 小时和 7 天边界、重复端点、5,000 与 5,001 条输入。未衡量实际因果识别质量。

## 回滚与复查条件

暂停单组评分不改变记忆。接入自动分组前应复查时间相同的显式方向、被裁掉的竞争边、同域计数及失效记录。改变排序、签名或阈值时重跑上述排列与状态观测。
