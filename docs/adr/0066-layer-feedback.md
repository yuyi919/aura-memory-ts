# ADR 0066 · 用同一份因果和策略证据预览有界信念反馈

状态：采纳

## 背景与约束

TASK-5.36 衔接 [信念裁决](0034-belief-resolution.md)、[因果历史](0050-causal-history.md) 与[策略撤回](0054-policy-retraction.md)。[maintenance_service.rs:L474-L506](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L474-L506) 将策略及因果证据反馈给信念，并保存审计明细。[belief.rs:L1864-L1868](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1864-L1868) 要求下一次裁决仍从记录重建。按 [ADR 0029](0029-fact-preservation.md) 分开保存原始行为与产品安全要求。

## 候选与取舍

- 公开接收策略、因果报告最简单，但调用方可以绕开已经撤回或失效的来源。选择从 `CausalHistory` 内部复用 `policyHints` 的证据校验、作用域、冲突压制和撤回状态。需重新投影当前证据，每次都有计算成本。
- 原地改写裁决可以少存一份结果，但分数会与原始假设不一致，重放同一输入还会叠加反馈。选择单独返回预览，显式接收每个目标的历史波动值。来源真实性、跨轮身份与何时持久化仍是调用方责任。
- 反馈下限既可以直接删除，也可以仅在原区间内生效。选择后者，保留正常输入的原始保护。明显误增、误报和非有限结果只保留诊断，不提供切换开关。

## 决策与非目标

1. [`previewLayerFeedback`](../../packages/service-memory/src/causal-history.ts) 接收 `PolicyInput`、同域 `FeedbackVolatility[]` 及可选拓扑。每个裁决必须有且只有一条波动记录，取值在 0 到 1 之间。新目标由调用方显式给 0。检查裁决时点、成员、胜者、连续稳定次数及第一名来源的平均置信度。只对仍在使用的模式和已通过筛选的提示计算。撤回提示不影响其因果来源，失效因果不会参与反馈。
2. [内部纯函数](../../packages/service-memory/src/layer-feedback.ts) 采用 [belief.rs:L1883-L1960](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1883-L1960) 的五种策略方向、候选权重 0.6、稳定与候选因果权重，以及拒绝时的反证比例。拒绝的策略没有信号，拒绝的因果仍提供负向压力。一个来源对同一目标只计一次。按 [UP-102](../references/upstream-issues.md#up-102) 用确定顺序执行各次 f32 运算，来源明细按目标、策略先于因果、各自来源 ID 排序。
3. 按 [belief.rs:L77-L81](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L77-L81) 和 [belief.rs:L1963-L2003](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1963-L2003) 将单次置信度变化限制在 `[-0.18, 0.08]`，波动变化限制在 `[-0.06, 0.20]`。波动限定在 0 到 1。置信度限定在 `min(旧值, 0.05)` 到 1，防止 [UP-100](../references/upstream-issues.md#up-100) 负向反增和正向过量。旧置信度为 0 时分数取新置信度，其余按新旧置信度比缩放。仅对 [UP-103](../references/upstream-issues.md#up-103) 的中间溢出推迟一次舍入，最终分数必须为有限 f32。
4. [UP-101](../references/upstream-issues.md#up-101) 只把置信度的严格升降计入方向，纯波动变化仍有审计记录。保留 [UP-104](../references/upstream-issues.md#up-104) 的极小量保护和分摊边界。按目标前后值及净变化核对实际调整。不能直接相加各来源分摊，也不能把每条明细的前后差额重复计入。
5. 返回 `FeedbackReview`。不修改原始记录、假设、胜者、稳定次数、历史状态或存储。预览不判定来源是否属实，不回写后续裁决或召回。`belief.rs` 与维护编排仍为部分实现。

## 可重复证据

基线 `695ca25`，上游 `739081e6`，Rust 1.100.1。按[复现说明](../../scripts/fixtures/README.md#phase-4-分层信念反馈)用 1、4 线程生成[常规与诊断](../../fixtures/golden/phase-4/layer-feedback.json)和[顺序与溢出](../../fixtures/golden/phase-4/feedback-order.json)。65 个常规样本含 71 个目标，47 个触及，64 条审计明细。另对照 1 个固定顺序分支，保留 8 个诊断样本。扩展 4,096 组共 8,192 条明细逐位相同。

运行 `pnpm exec vp test run layer-feedback` 与 `pnpm run verify`。Node 26.15 和 Chromium 156 复测含全部 120 种输入排列、真实策略撤回、拒绝因果、低置信度和来源不一致。未验证真实用户反馈分布、定时写回、跨进程波动持久化或对召回质量的影响。

## 回滚与复查条件

停止调用预览即可，既有裁决和纠错仍有效。将反馈用于持久化、重排或跨轮传递前，需复核来源版本、波动继承、幂等和事务失败后的行为。修改 f32 舍入、分摊门槛或信号方向前重跑完整对照。
