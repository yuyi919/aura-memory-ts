# ADR 0067 · 按当前事实版本衔接信念裁决

状态：采纳

## 背景与约束

TASK-5.37 落实 [maintenance_service.rs:L351-L368](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L351-L368) 中的信念更新报告。[ADR 0065](0065-maintenance-claim-groups.md) 已按真实成员生成候选，但相同成员仍可改写正文。[UP-105](../references/upstream-issues.md#up-105) 表明只重算 SDR 无法避免把旧确认与稳定次数带给相反事实。需保持 [ADR 0034](0034-belief-resolution.md) 的单组裁决和 [ADR 0036](0036-scoped-world-verdict.md) 的独立判定边界。

## 候选与取舍

- 沿用粗分组键或成员列表最便于跨轮追踪。两者都无法发现同 ID 的正文替换。选择给完整组附加证据版本。保守地重置连续性会让仅调整标点的记录也重新积累稳定次数。
- 为每条记录单独持有永久版本号需要改写存储。将正文直接拼入下游信念 ID 又会在报表里暴露文本。选择用既有非加密 XXH3 生成固定长度的本地 ID，并在内存中额外保留当前完整版本做碰撞核验。这增加了与当前参组正文大小成正比的内存。ID 不能作为授权凭据或匿名化手段。
- 可变的全局引擎在中途失败时可能已经改变历史。采用不可变的单轮实例。调用方成功完成后续步骤后再保留新实例，传入真实、紧邻且同域的前轮。代价是宿主重启后无法仅凭序列化的报告恢复连续次数。

## 决策与非目标

1. [`BeliefRound`](../../packages/service-memory/src/belief-round.ts) 接受授权域、观察时点、完整 `EpistemicRecord` 及创建时间和显式矛盾边。按 [ADR 0065](0065-maintenance-claim-groups.md) 在当前有效、存活的记录中分组，按 [UP-019](../references/upstream-issues.md#up-019) 不扫描任意关系文本。缺失端点或自环拒绝，跨组和未参组的端点对不参与组内裁决。语义类型 `contradiction` 仍按 [belief.rs:L1764-L1817](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1764-L1817) 处理。
2. 用域、语义类型、前三标签及成员 ID 组成的组键，再按 UTF-8 ID 顺序追加各成员 ID、原文、创建时点、有效起止与来源类型。用固定结构的 JSON 表示，缺失端点写 `null`。生成 `b-` 加 16 位十六进制 ID。同轮重复 ID 或相邻两轮不同版本碰到相同 ID 均拒绝。版本改变按旧组移除和新组创建统计。其余标签、动态权重、置信度与冲突关系不直接充当版本。
3. 调用 [`resolveBelief`](../../packages/service-memory/src/belief-resolution.ts) 从原始证据重新打分。保留假设 ID 规则与逐步 f32 运算。前轮必须来自同一运行时的真实实例，拒绝跨域和时间倒退，允许同一时间再次执行。按 [belief.rs:L1578-L1639](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1578-L1639) 仅有前赢家的保留组换人或转未决时计修订。移除和从未决恢复分别统计。修订率分母为当前组数，最小为 1。前轮缺失或中间空窗都从首次胜出开始。
4. `claims` 和 `beliefs` 按组内最小 ID 对齐，内容冻结。只提供共识和报告，不自动转移世界判定，也不修改任何历史证伪。旧事件不能跨版本应用。ID 相同也不证明外部确认仍适用于当前赢家。调用方必须保留历史判定和来源，核实赢家与证据连续性。候选仍可能包含不同事实，不能借此自动硬合并。
5. 本轮不持久化引擎、不隐式连接真实时钟、不更新概念或策略、不将反馈预览写入假设。`belief.rs` 保持部分实现。

## 可重复证据

基线 `e8425c9`，上游 `739081e6`，Rust 1.100.1。见[复现说明](../../scripts/fixtures/README.md#phase-4-信念裁决轮次)。固定信念时钟后重放 [41 组 106 步](../../fixtures/golden/phase-4/belief-round.json)，241 条次证据、102 条次矛盾边、93 个信念、171 个假设，累计 40 次创建、7 次移除、15 次修订。另在原样归档重放[一组不变与五组编辑](../../fixtures/golden/phase-4/belief-version.json)。各以 1、4 线程运行，忽略随机 UUID 本身，逐项比对成员和数值。

运行 `pnpm exec vp test run belief-round` 与 `pnpm run verify`。Node 26.15 和 Chromium 156 复测倒序、越域、空窗、编辑、不可变结果和因果输入。另用打包入口对照四节点冲突图的 4,096 种两轮转换，905 次修订和 55 次连续胜出均相同。未测跨实例身份恢复、全量用户图或并发写入。

## 回滚与复查条件

停用跨轮衔接，继续逐组裁决并按首次出现处理。更改版本字段、允许序列化恢复、自动传递确认或持久化反馈前，必须复查身份冲突、旧纠错、成员变更、重放顺序和失败后的历史一致性。
