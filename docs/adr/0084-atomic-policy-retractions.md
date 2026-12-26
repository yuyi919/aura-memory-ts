# ADR 0084 · 在一次审计快照上原子撤回多条策略

状态：采纳

## 背景与约束

TASK-5.53 复核 [ADR 0070](0070-discovery-round.md) 的发现轮次。Rust 的 [policy.rs:L254-L261](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L254-L261) 直接从现有提示与键索引中删除，[aura.rs:L9636-L9659](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L9636-L9659) 另行保存。按 [ADR 0054](0054-policy-retraction.md)，TS 使用单域历史中的纠正防止 [UP-065](../references/upstream-issues.md#up-065) 重建后反弹。原 TS 每次单独撤回都重新组装同一份审计证据。重复计算来自 TS 调用方式。

## 候选与取舍

- 逐条调用既有方法可复用校验，但每条都要重建因果和策略。若对同一可变历史连续调用，后续失败也不会撤销前面的成功。
- 直接信任调用方提交的提示或只核对短 ID 可以省掉重建，却无法证明证据来源、完整键与时间仍匹配。长期缓存派生结果还要处理外部输入、拓扑和真值变化。
- 选择只在一次调用内建立一份完整审计索引。按 [policy.rs:L613-L633](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L613-L633) 核对每条提示的唯一来源。冲突抑制先于撤回过滤，隐藏提示不改变其他目标的身份或抑制状态。共用一个审计结果不会使正向建议因警告被撤回而递补。

## 决策与非目标

1. [`CausalHistory.retractPolicyHints(input, requests, topology?)`](../../packages/service-memory/src/causal-history.ts) 接收已有的 `DiscoveryRetraction` 密集数组。批量请求和目标均为自有、可枚举的普通数据。保留单条方法及其默认理由。两者共享受重入保护的校验和提交逻辑。
2. 先校验每个目标域与理由，再重建一次审计。仅对当前可撤回的 ID、完整键和更新时间全部吻合的目标暂存纠正。取用后从本次索引移除，重复、过期或不匹配返回 `false`。跨域、异常证据、畸形输入或重入抛错。有效快照上的空请求成功且不产生纠正。
3. 为触及的每个因果来源复制行动表。全部成功才写入，失败时即使该来源原已有其他行动的纠正也不改变。继续保留同一来源上的其他行动和失效记录。按域授权和提供最新快照仍由宿主负责，同秒同键重放的限制不变。
4. [发现轮次](../../packages/service-memory/src/discovery-round.ts) 在前轮副本上先处理全部撤回，再处理因果失效。任一失败都不请求外部判定、不发布新轮。本轮没有提供跨进程事务、撤回撤销或合并其他层的读取。完整来源列表仍随实际输出量增长，不以截断来源节省空间。

## 可重复证据

基线 `8b1e1c5`。按[生成说明](../../scripts/fixtures/README.md#phase-4-批量撤回)在固定 Rust `739081e6` 的公共引擎上连续执行有效单项，保存并重开。1 与 4 线程输出相同。[20 组](../../fixtures/golden/phase-4/policy-batch.json) 涵盖 5 类行动，265 条提示撤回 135 条，核对剩余 130 条提示及 36 个展示位置。另重放原 17 组单项和 5 组重建诊断。整批失败保护是独立的 TS 不变量。

`pnpm exec vp test run policy-batch discovery-work policy-retraction`。在 [64 行回归](../../packages/service-memory/tests/discovery-work.test.ts) 中，撤回 16 条时 `readPolicyInput` 从 18 次降至 3 次，其中 2 次为当前轮的提示与反馈，1 次为前轮撤回。节点数增至 1,024、撤回 1、8、16 条，均为 3 次。统计只含发现构造，不含展示。[兼容与保护测试](../../packages/service-memory/tests/policy-batch.test.ts) 在 Node 26.15 和 Chromium 156 各 23 项，读取次数的插桩测试在 Vite+ 单独执行。未验证真实多写者并发和故障恢复。

## 回滚与复查条件

可停用批量入口，在历史副本上逐条校验，全部通过才发布整份副本。若撤回会改变其他提示的身份、冲突抑制、证据贡献或触发来源数，需要重新评估批内共用快照。
