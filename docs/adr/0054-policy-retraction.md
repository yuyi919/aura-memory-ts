# ADR 0054 · 单条策略撤回独立于因果失效

状态：采纳

## 背景与约束

TASK-5.24 承接 [ADR 0050](0050-causal-history.md) 的历史与 [ADR 0053](0053-policy-surface.md) 的展示。[aura.rs:L9636-L9659](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L9636-L9659) 允许用户撤回单条提示。保存和重开后提示已消失。相同证据再次触发 [policy.rs:L270-L280](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L270-L280) 时它却会重新出现，见 [UP-065](../references/upstream-issues.md#up-065)。

## 候选与取舍

- 仅删除本轮提示最接近原始操作，但重算会覆盖用户纠正。按整个因果模式作废可以防止重现，也会屏蔽同一原因下的新风险提示。
- 按展示文案或短 ID 屏蔽可能碰到重复、截断和哈希冲突。选择以同一授权域中的完整因果身份和行动类别为准，核对 ID、完整键和时间。代价是每次单独撤回都需要重算审计列表。后续 [ADR 0084](0084-atomic-policy-retractions.md) 让同一批请求共用一次重算。
- 在冲突处理之前丢弃撤回项会使被压制的正向提示递补。保留真实证据对冲突的影响，再移除撤回项，重新汇总和分配名额。

## 决策与非目标

- [`CausalHistory.retractPolicyHint(input, target, reason?, topology?)`](../../packages/service-memory/src/causal-history.ts) 在同一更新保护下校验快照和 `PolicyReference`。从当前 `policyHints` 审计结果取得引用，要求 `namespace`、`id`、`key` 与 `lastUpdated` 完整。跨域、缺失证据、畸形字段或重入抛错。无匹配、重复撤回或时间不符返回 `false`。只有首个成功操作留下原因和时间。时间为宿主提供的快照秒值，同一秒内相同身份无法区分版本。宿主须提供最新的完整授权快照，历史不认证调用者，也不提供防重放协议。
- [`buildPolicyHints`](../../packages/service-memory/src/policy-hints.ts) 按 [policy.rs:L371-L401](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L371-L401) 完成生成和冲突抑制，之后过滤撤回，再计算各状态数量和均值。已撤回项不占展示名额。不同的行动类别有独立键。原行动再次出现仍受撤回约束。因果边、评分、信念和原始记忆均不变。
- 同一历史实例以因果 ID 索引最新来源，保留可选因果失效和每种行动至多一份策略撤回。`policyRetractions()` 按完整键的 UTF-8 顺序返回只读记录。空窗口保留标记。同键换源后只跟踪最新来源，按 ADR 0050 通知真实删除时清除相关标记。调用方必须完整提交失效的信念 ID，并同步移除上游输入。历史只保留身份、来源引用与人工纠正，不拷贝原文，调用者传入的理由本身可能敏感。
- 撤回总量随仍有来源的被纠正模式数增长。本轮不做持久化、恢复、撤回的撤销、跨实例同步或模型执行，`policy.rs` 仍为 `partial/temp`。

## 可重复证据

基线 `f8c3d4e`。[重放步骤](../../scripts/fixtures/README.md#phase-4-策略撤回) 使用 Rust 1.100.1 和 `739081e6` 原始公共接口，1 与 4 线程输出一致。17 组 30 步包括 23 次成功、4 次重复、3 次未知及 5 次补位，覆盖五种行动。TS 比较每一步和最后的可见状态，Rust 单独验证保存重开，另有 5 个跨重建反例。

`pnpm exec vp test run policy causal outcome` 和 `pnpm run verify`。[兼容测试](../../packages/service-memory/tests/policy-retraction.test.ts) 与[产品反例](../../packages/service-memory/tests/policy-retraction-safety.test.ts) 可在 Node 26.15、Chromium 156 复测。覆盖行动反转、同键换源、删除、空轮、同因冲突和重新进入更新的尝试。未验证 TS 跨进程恢复或多写者并发语义。

## 回滚与复查条件

若单条撤回被绕过，暂停对外展示并保留当前纠正，避免清空历史或将提示撤回扩大为证据删除。引入多因模式、修改策略主键、增加恢复或跨进程共享前，先复测当前五类动作和重算、删除、冲突的顺序。
