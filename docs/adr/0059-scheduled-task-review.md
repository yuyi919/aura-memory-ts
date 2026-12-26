# ADR 0059 · 计划提醒与逾期反思采用同一日历日

状态：采纳

## 背景与约束

TASK-5.29 为 TASK-5.3 的确定性维护提供任务提醒和反思中的阻塞项。[maintenance_service.rs:L574-L574](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L574-L574) 先检查计划任务，[aura.rs:L6592-L6607](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L6592-L6607) 再生成反思。同一条任务在提醒、反思和项目时间线上可能有不同结论。按 [ADR 0029](0029-fact-preservation.md) 保留原始冲突，并从上游其他路径核实意图。

## 候选与取舍

- 分别照搬两个判定会把尚未到期的任务提升为高危阻塞，还会漏掉仅填写日期的逾期任务。用时间戳先后替代日级判定则改变整天任务的语义。
- 所有时间戳先转 UTC 再取到期日，便于比较绝对时刻，却会把带偏移的日历提醒移到另一日。选择 [background_brain.rs:L1101-L1162](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1101-L1162) 和 [aura.rs:L9268-L9281](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L9268-L9281) 共同使用的日历规则。其代价是提醒按写入的日历日组织，不能替代精确到时分的调度器。
- 只公布入选的两条阻塞项，调用者无法区分两条和更多候选。保留前两条和独立的总数。原版汇总元数据仍按 [ADR 0058](0058-maintenance-history.md) 解读。

## 决策与非目标

- [`reviewScheduledTasks`](../../packages/service-memory/src/maintenance-schedule.ts) 接收显式的单域授权任务列表与标签。身份、文本、范围、普通数据形状及 ID 唯一性在过滤前检查。强度和显著性限制在 0 至 1，先转 f32。任务列表由宿主依据可见性提供，未发通知、未读取宿主时钟也不改变任务状态。
- 显式参考时刻按 RFC 3339 解释为绝对时刻，取 UTC 日期作为今天。到期日保留输入所写日期，兼容 Chrono 的 `%Y-%m-%d` 日期回退。非法日期跳过。按 [UP-078](../references/upstream-issues.md#up-078)、[UP-079](../references/upstream-issues.md#up-079)、[UP-080](../references/upstream-issues.md#up-080)，只有早于今天才算逾期。保留 [UP-081](../references/upstream-issues.md#up-081) 中项目时间线识别的全部明确完成标记。
- 今天与已逾期任务在同一组，明天的任务后置。组内按显著性降序，逾期加 f32 的 0.25。文案优先使用已有描述，即使它是空串。仅在缺失时用内容。
- 阻塞项独立按 [maintenance_service.rs:L806-L839](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L806-L839) 逐步计算 `f32(逾期天数 + 显著性) + (1 − 强度)`，每一步按单精度舍入。逾期至少三天或显著性至少 0.70 为高严重性，其余为中。预览取内容的前 56 个 Unicode 标量，超长加省略号。按 [UP-082](../references/upstream-issues.md#up-082) 同分时按 ID 的 UTF-8 顺序决定。提醒可随任务数线性增长并需要排序，阻塞项只保留前二，`overdueCount` 在截断前计数。

## 可重复证据

基线 `47cd876`。在 `739081e6` 临时归档[提取原函数](../../scripts/fixtures/README.md#phase-4-计划任务)，仅替换当前时刻。Rust 1.100.1 采用 1 与 4 线程输出一致。[42 组对照](../../packages/service-memory/tests/maintenance-schedule.test.ts)共 50 条输入、32 条提醒与 23 条阻塞。另有 12 组诊断、17 种视图，每组重建 256 次。日期扫描另外核对 19,695 组输入的提醒文本和逾期判定。

`pnpm exec vp test run maintenance-schedule maintenance-history trust` 与 `pnpm run verify`。Node 26.15 与 Chromium 156 重放 42 组对照和[日界及保护用例](../../packages/service-memory/tests/maintenance-schedule-safety.test.ts)，涵盖 1,200 条同分任务。日期扫描只在 Node 运行。未验证项目图收集、日历地区设置、提醒发送或长期存储。

## 回滚与复查条件

可暂停读取此报告，保留源任务与对照。在支持指定地区的今天、精确到期时刻或扩大完成状态词表之前，先明确产品语义，再复测跨日、闰年、排序与同分截断。
