# ADR 0063 · 按完成证据和独立年龄规则预演归档

状态：采纳

## 背景与约束

TASK-5.33 负责 [maintenance_service.rs:L574-L604](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L574-L604) 的后置归档。Rust 对缓存等临时记录设置年龄和最近保留名额，对任务另设完成后保留期。在 [aura.rs:L4975-L5000](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L4975-L5000) 更新状态时，原来的 `timestamp` 会保留。用它代替完成时间会误删刚办完的旧任务。按 [ADR 0029](0029-fact-preservation.md) 同时保存原版证据和产品保护。

## 候选与取舍

- 完全复刻完成时间回退会保留原版误删。每次预演都用当前时间补缺会捏造事件，还可能使任务永不过期。选择缺失时保留并报告 ID，由掌握事件证据的宿主补齐时间。代价是无证据的历史任务可能长期保留。
- 取消所有年龄规则能保护任务，却会让缓存失去独立的过期语义。保留 [background_brain.rs:L1191-L1258](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1191-L1258) 的先后顺序。若一条任务同时带有独立的缓存标签，即使刚完成也可能先被年龄规则选中。宿主应按用途选择标签，必要时显式禁用相应年龄规则或设置保护位。
- 重复按规则扫描全部记录容易理解，但重复标签与重叠规则会增加开销。按标签索引一次，时间相同按 ID 的 UTF-8 字节序升序。后续规则跳过已经移除的 ID，空间随匹配的标签数增长。后续 [ADR 0083](0083-ordered-archival-quotas.md) 保留相同名额语义并消除同一桶的反复扫描。

## 决策与非目标

1. [`previewMaintenanceArchival`](../../packages/service-memory/src/maintenance-archival.ts) 接收单个已授权域、显式 RFC3339 时钟和完整快照。批量校验后才出结果。共享的 `GraphRecord` 允许省略显著性，归档入口在运行时要求显式提供 [0, 1] 内的值，比较用 f32。独立消费测试校验缺值即拒绝。主记录 ID 和命名空间不接受 NUL。外部目标、历史来源和别名沿用图输入契约，按完整字符串匹配，不拼接分隔键。沿用 [ADR 0062](0062-maintenance-lifecycle.md) 的生命周期保护与 [UP-088](../references/upstream-issues.md#up-088) 的永久身份保护。`archiveProtected` 由宿主按标签计算。
2. `rules` 和 `completedRules` 省略时分别采用 [background_brain.rs:L88-L162](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L88-L162) 的 10 条年龄规则与 2 条完成规则。空数组关闭对应策略。年龄规则只计入存活记录。先保留最新的 `keepRecent` 条，受保护的记录也占名额。然后只归档早于截止时刻、显著性低于 0.70 且无保护的记录。重复标签只占一次名额。
3. 年龄取第一个可解析的 `timestamp`、`createdAtMetadata` 或规范 `createdAt` 秒值。按 [background_brain.rs:L1164-L1180](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1164-L1180) 对负秒向下取整，分数部分钳制后截断到纳秒，超出 Chrono 范围回退到显式时钟。以秒和纳秒两部分比较，保留闰秒。减零天保持原值，减正天数先归一化额外的一秒。按 [UP-093](../references/upstream-issues.md#up-093) 在任何规则截止日越界时拒绝整批。
4. 完成规则仅匹配 `completed`、`done`、`cancelled` 和 `archived` 原文，无存活门槛，显著性和保护条件保持相同。按 [UP-092](../references/upstream-issues.md#up-092) 只接受明确的 RFC3339 `completedAt`。其余条件满足但缺乏有效完成时间的记录，进入排序去重的 `missingCompletionIds`。不推断有效日期是否真实属于最近一次完成事件。
5. 按本轮实际移除 ID 清理剩余记录的连接和类型，保留其他窗口外目标和历史 `causedById`。不更新索引、不写入存储、不触发任务提醒。该结果不能直接作为并发删除授权。

## 可重复证据

基线 `817054f`。按[复现步骤](../../scripts/fixtures/README.md#phase-4-归档)用 Rust 1.100.1 在 `739081e6` 归档运行 1、4 线程。固定时钟的 [50 组常规样本](../../fixtures/golden/phase-4/maintenance-archival.json) 涵盖 158 条记录，归档 63 条、保留 95 条。另有 15 组原始诊断。512 批混合规则共 24,576 条，归档 6,886 条，两端移除名单和保留内容一致。真实 `Aura::update` 实验分开执行，缺失和无效完成时刻都导致下一次维护立即删除，传入当前时刻时保留。

运行 `pnpm exec vp test run maintenance-archival` 和 `pnpm run verify`。Node 26.15 与 Chromium 156 分别重放固定样本和[独立保护测试](../../packages/service-memory/tests/maintenance-archival-safety.test.ts)。额外混合批次在 Node 运行。未验证 TS 的原子写回、崩溃恢复或集成维护调度。

## 回滚与复查条件

可将相应规则列表置空，或停用归档预演并保留上一份已核验快照。引入自动写回前需验证任务重开后的完成证据、混用标签的保留政策、记录与索引的事务边界。升级 Chrono 时重跑闰秒、日期极值和截止点样本。
