# ADR 0061 · 晋升前先分清独立支持与明确冲突

状态：采纳

## 背景与约束

TASK-5.31 对应 [maintenance_service.rs:L147-L156](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L147-L156)。若自动晋升沿用上一轮的支持、冲突和波动率，新出现的冲突要等下一轮才有机会影响门槛。即使先刷新，原版 [background_brain.rs:L727-L951](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L727-L951) 仍可能只让一个端点看到冲突。沿用 [ADR 0029](0029-fact-preservation.md) 的两种验收，保留原版诊断和独立业务保护。

## 候选与取舍

- 全部按出向关系优先，能复现旧维护结果，但 [UP-086](../references/upstream-issues.md#up-086) 三种输入都让有明确冲突的一端进入长期层级。把所有边无条件双向化又会增加未经观察的支持。只让明确冲突对两个端点生效。
- [record.rs:L596-L634](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L596-L634) 已包含置信度差的项，调用时只有当前值。[UP-087](../references/upstream-issues.md#up-087) 显示上游无法察觉前后变化。选择允许调用者传入显式前值。缺失时保留当前值作为基线，避免捏造变化或引入全局状态。
- 全部逐对扫描简单，但 [background_brain.rs:L734-L739](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L734-L739) 明确指出热门标签带来二次成本。硬截断邻居会低估冲突。选择按高频标签分组计票，逐条修正低频标签和有类型的边。如果仍超出工作量上限则拒绝整批。

## 决策与非目标

- [`reviewEpistemicSignals`](../../packages/service-memory/src/epistemic.ts) 输入同一授权域的衰减后快照。按 ID 的 UTF-8 顺序返回每条记录的新信号及阶段报告。原始强度先转 f32，只有至少 0.05 的记录投票和更新。其余保留旧信号，健康度照常计算，不计入阶段统计。授权与快照完整性由宿主保证，混域、重复 ID、非法数值和嵌套访问器一律拒绝。
- [UP-084](../references/upstream-issues.md#up-084) 和 [UP-085](../references/upstream-issues.md#up-085) 排除自环和空白标签，其他标签按原文去重。两条存活记录有连接或共享标签时，任一侧类型含小写 `conflict` 或 `contradict` 都先按冲突计。该子串规则会命中 `not_contradictory`，宿主需控制类型词表。Working 与 Identity 共享至少一个标签时冲突。一方语义类型为 `contradiction` 时需至少两个共享标签才传播该项冲突。
- 余下按原来方向取邻居。出边或共享标签使当前端进入判定，类型先取出向再回退到入向。同语义且有交集、至少两个共享标签，或 `causal`、`associative`、`coactivation` 任一成立即可支持。无权重的类型本身不能建立邻居，有共同标签时仍可解释关系。每端对同一邻居至多计一次。报告按端点计数。
- `previousConfidence` 必须来自同一记录的上一轮。依次加置信度绝对差、0.2 倍支持相对变化和 0.8 倍冲突相对变化，后两项分母各取新旧计数和 1 的最大值。和最高取 1。瞬时值占 0.3，已有波动率占 0.7。逐步按 f32 舍入。计数改变或波动率绝对差严格大于 `2^-23` 计一次更新，波动率至少 0.05 计为波动记录。健康度复用单精度对数，证据不足时支持占比取 0.5。
- [邻居计数](../../packages/service-memory/src/epistemic-neighbors.ts) 对至多 32 条记录的标签直接查倒排列表。其余标签按层级、语义和排序后的高频标签集合分组。每组先按相交标签数和对方组大小计票，扣掉自身，再对低频交集和关系端点逐一替换原票。组交集只保留当前组的一行。若各高频标签涉及的组数平方之和超过 `max(2^22, 32 × 高频标签成员总数)`，计算前抛出 `RangeError`，宿主应中止本轮晋升。此上限约束分组比较，未限制输入字节数、排序或图中已有边数。
- 不改门槛，不增加层级变化权重，不写回或晋升，不保存历史。不得把失败当成无冲突，也不得将相互关联的记录随意分批。

## 可重复证据

基线 `4606ba2`。按[重放步骤](../../scripts/fixtures/README.md#phase-4-晋升前信号)使用 `739081e6` 归档和 Rust 1.100.1，1 与 4 线程输出一致。[52 组普通对照及 9 组批次](../../packages/service-memory/tests/epistemic.test.ts)覆盖 59 轮常规更新和 5,280 条批量记录，另保留 9 组异常快照。Node 26.15 的 96 个种子图各两轮，合计 19,642 个逐轮结果逐位一致，单独计数。

`pnpm exec vp test run epistemic maintenance dynamics` 和 `pnpm run verify`。在 Node 26.15 与 Chromium 156 复测以上固定样本及[保护用例](../../packages/service-memory/tests/epistemic-safety.test.ts)。包括 1,536 条混合记录、3,072 条稀疏记录、拒绝 2,049 种同标签语义的过密组合。未测状态持久化、跨机器恢复及整轮事务串联。

## 回滚与复查条件

可停用此预览并暂停依赖它的自动晋升，保留原始记录与对照。调整方向、标签归一、前值来源或预算前，应先复测稀疏、密集、非对称冲突和临界舍入，再检查实际晋升结果。
