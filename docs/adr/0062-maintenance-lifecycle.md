# ADR 0062 · 在同一快照内预演修级、衰减与晋升

状态：采纳

## 背景与约束

TASK-5.32 串联 [maintenance_service.rs:L78-L202](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L78-L202) 的记录维护阶段。只检查晋升门槛，看不到前一步的降级、衰减和冲突更新。身份标签还可能与归档规则冲突。按 [ADR 0029](0029-fact-preservation.md) 保留完整原始调用证据，单独校验产品修正。

## 候选与取舍

- 逐步提交降级、归档、信号和晋升会暴露中间状态，后一步拒绝时还须回滚。选择同域快照预演，只有成功后才交出整批结果。空间代价是一份完整的已授权快照与中间索引。
- 将所有身份标签转换为固定记录可减少分支，但会改写操作员意图。[trust.rs:L18-L26](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/trust.rs#L18-L26) 分开描述身份标签和排除标签，[background_brain.rs:L678-L719](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L678-L719) 又明确了固定记录的优先级。选择单独跟踪本轮永久身份，不更改固定状态。
- 清理所有未提供的目标会破坏窗口之外的连接和历史因果信息。只删除指向本轮被移除对象的当前连接与类型，其余沿用衰减规则。

## 决策与非目标

1. [`previewMaintenanceLifecycle`](../../packages/service-memory/src/maintenance-lifecycle.ts) 接收一个授权域和显式周期。先校验整批，返回顺序为记录 ID 的 UTF-8 顺序。计数统一正零。只读记录自身提供的标签、关联 ID 与有效期，不能继承原型上的同名字段。解码时若宿主会拦截同名字段赋值，整批拒绝，避免丢失固定状态或有效期。标签默认集合在模块加载时初始化，配置也只读自有字段。独立 ESM 进程在首次导入前安装继承的空集合，验证默认身份保护和非身份晋升门槛都未失效。沿用 [ADR 0025](0025-maintenance-decay.md)，`archiveProtected` 是宿主计算的标签保护位，未引入独立安全过滤服务。
2. 周期与间隔按规范十进制 u64 字符串精确取余，周期可为零，间隔默认 10。[UP-090](../references/upstream-issues.md#up-090) 禁止零间隔。整除时按 [background_brain.rs:L659-L725](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L659-L725) 检查 Identity，依序保留固定和显式身份记录，降级非身份标签，其他仅在至少 20 次激活且强度至少 0.9 时保留。未到周期返回 `levelFix: null`。
3. 开启衰减时使用原有路由和逐步 f32 清边语义。[UP-088](../references/upstream-issues.md#up-088) 将身份标签对强度和存在性的保护扩展到所有层级。独立衰减原语仍接受调用方已完成分类的快照。标签集合按原文匹配，可单独替换，空列表即清空此项。
4. 无论是否启用衰减和晋升，都刷新 [ADR 0061](0061-epistemic-signals.md) 的同域信号。前轮置信度仅消费一次，下一轮以返回的当前值为基线。调用者若在两轮之间修改了置信度，应显式提供修改前的值。
5. 开启晋升时复用 [ADR 0024](0024-record-dynamics.md) 的基础门槛和认知门槛。Working 到 Decisions 保留原放行规则。进入长期层级前检查显式矛盾、冲突与波动。身份门槛通过后，按 [UP-089](../references/upstream-issues.md#up-089) 单独阻止非身份标签进入 Identity，计入 `blockedNonIdentity`。身份标签同时命中时优先。单轮至多升一级。
6. 晋升阶段也移除无保护的死亡记录。按 [UP-091](../references/upstream-issues.md#up-091) 合并两份移除名单后清理相关边，保留历史 `causedById`。不修改在线记录、日志或索引。洞察、定时器、通知、写回和后续发现均由其他阶段承担。

## 可重复证据

基线 `5f62b40`。按[复现命令](../../scripts/fixtures/README.md#phase-4-初始维护)在 `739081e6` 归档增加可见性桥接。Rust 1.100.1 以 1、4 线程双跑一致。[42 组对照共 53 步](../../packages/service-memory/tests/maintenance-lifecycle.test.ts)，实际处理 119 条次，衰减归档 8 条、晋升阶段归档 5 条、晋升 20 次。原始诊断另有 10 组。每一步都从上游存储读回，不验证进程崩溃后的恢复。

`pnpm exec vp test run maintenance-lifecycle epistemic maintenance-decay` 和 `pnpm run verify`。在 Node 26.15 与 Chromium 156 复测固定样本和[独立保护用例](../../packages/service-memory/tests/maintenance-lifecycle-safety.test.ts)，包括上一轮单侧冲突、时间保护、原型字段、负零、标签优先级与 u64 极值。未验证 TS 的写入事务或任务调度。

## 回滚与复查条件

可以停用整轮预演，保留上一份已核验快照。宿主接入写回前需验证批量原子提交、并发更新和失败回滚。修改标签含义、晋升门槛或清边范围前，复核多轮存储样本和事实保护测试。
