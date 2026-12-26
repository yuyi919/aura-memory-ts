# ADR 0072 · 用一份有效快照预演单域维护全周期

状态：采纳

## 背景与约束

TASK-5.42 收口 TASK-5.3 的独立维护调用。[aura.rs:L6429-L6636](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L6429-L6636) 按修级衰减、发现、清理、趋势和反思顺序执行。它混合锁、缓存、计时、持久化和计算，且有效期过滤晚于晋升。按 [ADR 0004](0004-forma-effect-service-isolation.md) 将编排交给 Forma，算法和一次性服务实现留在纯 ES2023。

## 候选与取舍

- 每个阶段接受一份外部快照会让时点、裁决与来源错位。选择由调用方提供完整单域输入，内部派生各层。每次求值单独创建 Layer，阶段失败时丢弃该运行的状态。代价是多次校验和复制，不在本轮引入共享缓存。
- [UP-113](../references/upstream-issues.md#up-113) 证明只在信念阶段过滤已太晚。选择在修级前区分当前与非当前记录，继续保留后者及其对其他记录的引用。也在独立的 [末段](0071-post-discovery.md) 排除非当前记录的年龄和完成规则投票，避免其挤占保留名额。
- 合并或归档后继续沿用发现结果，可能展示失去依据的建议。仅按提示中的记录 ID 删除，无法覆盖竞争、抑制和反馈的间接影响。重跑发现又可能需要第二次外部裁决。选择保留发现阶段审计，把末段实际移除视为活动证据失效。只继承显式纠错与趋势，待下轮重算建议和争议。该轮与移除无关的建议也会暂缺，下一轮的连续胜出和保留率从空集合重新开始。

## 决策与非目标

1. [`previewMaintenance`](../../packages/service-memory/src/maintenance-cycle.ts) 先复制请求，再返回可重复执行的 Effect。[`maintenancePass`](../../packages/service-memory/spec/memory.lisp) 生成 `Effect.gen`，依次调用 `initializeCycle`、`discoverCycle`、`finishCycle`、`summarizeCycle`。只依赖一次运行内的 `AuraMaintenance`。不启动后台任务，不接入宿主 I/O、外部模型、存储或图写入。坏输入返回 `InputError`，各阶段失败返回仅标明阶段的 `AlgorithmError`。
2. 提供完整 [PostDiscoveryWindow](../../packages/service-memory/src/maintenance-input.ts) 与十进制 u64 周期。相邻运行要求同一授权域、时点不倒退、周期严格递增。前轮只能是真实成功实例。时间顺序和归档按 RFC3339 纳秒比较，记录有效期沿用 f64 Unix 秒的左闭右开规则。保留 32 个已完成周期用于下轮重算，先用边界前一条累计值计算差值再裁剪。摘要覆盖最近 8 轮。宿主保管长期纠错、并行分支选择和外部判定。
3. [生命周期](../../packages/service-memory/src/maintenance-lifecycle.ts) 仅更新有效子集。活跃端点间经宿主确认的显式矛盾在晋升前作双向临时冲突票，优先于共享标签，不写入关系。非当前记录保留原证据，只有指向实际移除记录的邻接与类型会清理。洞察基于生命周期后的有效存量。`reflectEnabled` 控制晋升和弱记录清退，末尾的反思仍执行。低层 `previewMaintenanceLifecycle` 无时钟，继续由调用方限定输入。
4. [发现](0070-discovery-round.md) 的同步只读回调逐赢家给出外部判定。对上一活动快照应用明确的撤回与失效指令。发现后仅执行 `safe` 合并。`report.lifecycle`、`insights` 和 `discovery` 是各阶段审计。`post.records` 是完整幸存投影。`removedIds` 汇总各阶段移除，而 `metrics.recordsArchived` 只计上游末段归档。当前任务与连接基于有效幸存者。`hints` 限总数 10、单域 3，当前争议检查最多 4 组。
5. [度量和反思](../../packages/service-memory/src/maintenance-report.ts) 取全量输入数、各阶段真实计数及赢家修订率，分开保留四层身份变化。累计纠错为有效撤回和因果失效的总数。时长字段填 0、主阶段为 `unmeasured`，无性能结论。历史摘要可以包含当时有效、现在失效的条目，只作审计。对当日任务沿用 [UP-078](../references/upstream-issues.md#up-078) 的日界，保留提醒，逾期从次日算起。

## 可重复证据

基线 `871e213`。按[生成说明](../../scripts/fixtures/README.md#phase-4-维护全周期)，在固定上游 `739081e6` 用 Rust 1.100.1 和 1、4 线程分别重放，比较原始输出和排版结果。[全周期](../../fixtures/golden/phase-4/maintenance-cycle.json) 22 组 68 步，21 组 66 步对齐。`switches-off` 两步原版均对同一任务报告逾期 0 天，保留分数 `3f5eb852`，独立检查两轮的差异和所有其他字段。[有效期](../../fixtures/golden/phase-4/maintenance-cycle-issues.json) 2 组对齐，4 组保留上游错误。仅统计确定性投影，每组只计一次。

运行 `pnpm exec vp test run maintenance-cycle post-discovery maintenance-lifecycle epistemic-signals discovery-round` 和 `pnpm run verify`。Node 26.15 和 Chromium 156 对照正反序输入、逐轮真实 TS 输出、f32 位型、分叉纠错、失败重试、窗口边界与展示额度。未验证存储恢复、跨进程接续、真实并发写入、嵌入、学习拓扑或宿主提交。可选学习组件单独跟进。

独立 High 审查发现两处 TS 问题。旧的洞察投影没有传递默认或自定义的永久身份保护，低强度用户资料每轮都可能被错误预警。现在仅在洞察投影中应用与修级和衰减相同的身份标签决策，不改动宿主的保护位。另一个问题是缺少标签时，宿主原型上的值会使重放凭空出现聚类。沿着同一入口检查，还发现继承的因果父项会屏蔽因果链与意外关联，继承的显著性会使记录跨过重要性门槛。统一只读自有字段，相关[五项回归](../../packages/service-memory/tests/maintenance-cycle-safety.test.ts)先失败后通过。

## 回滚与复查条件

可退回独立阶段调用，保留有效期和显式纠错约束。接入持久化、长周期状态、学习输入、增量依赖跟踪或改为实际提交前，重审移除后重新裁决、纠错迁移、冲突时序、来源版本和写入原子性。
