# ADR 0053 · 从同一授权快照筛选可展示的策略提示

状态：采纳

## 背景与约束

TASK-5.23 为 TASK-5.3 的维护流程提供单命名空间的只读展示入口。[aura.rs:L9704-L9725](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L9704-L9725) 和 [epistemic_runtime.rs:L807-L817](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/epistemic_runtime.rs#L807-L817) 区分全局与按命名空间的查询。[ADR 0052](0052-policy-hints.md) 的审计提示包含拒绝和抑制项，旧报告也无法反映后续撤销。

## 候选与取舍

- 接收任意带分数的提示可省去重算，但调用方容易误用缓存的审计结果。选择通过同一个 `CausalHistory` 核对证据和撤销。过滤已评分行的函数保留在包内，供 Rust 边界重放。
- 原版先去重再检查配额，最后从文案末尾裁掉超长部分。该顺序会漏掉可用提示，还可能丢掉核验理由。选择保持完整领域字段，在模板内只缩短域名，并只登记真正显示的文字。
- 按源码和原版稳定项样本保留状态差异。[policy.rs:L887-L891](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L887-L891) 的置信度注释单看容易理解为所有状态都需要 0.55。[policy.rs:L982-L990](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L982-L990) 明确把它放在候选分支，稳定项无需再过这项检查。

## 决策与非目标

- [`history.surfacePolicyHints(input, limit?, topology?)`](../../packages/service-memory/src/causal-history.ts) 读取同次真实窗口，复用完整发现，不接受外来报告。要求与 [ADR 0052](0052-policy-hints.md) 相同的授权、来源与新鲜度。保留审计入口原文和全部状态。单次请求限定历史实例的命名空间，不提供跨租户总览。
- [过滤原语](../../packages/service-memory/src/policy-surface.ts)按 [policy.rs:L960-L992](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L960-L992) 校验来源、非空域名和文案。允许 `Stable`，以及策略分至少为 f32 的 0.70 且置信度至少为 f32 的 0.55 的 `Candidate`。按 [policy.rs:L994-L1016](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L994-L1016) 依次以策略分、置信度、风险分、是否稳定降序排列，最后按完整键 UTF-8 升序。
- [UP-061](../references/upstream-issues.md#up-061) 与 [policy.rs:L893-L897](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L893-L897) 对每个主题域最多取 3 条，本次总计最多 10 条。`limit` 缺省为 10，要求非负安全整数，超过 10 按 10 处理。零预算返回空列表，仍然校验输入。比较完整键与展示文案，先检查域名额和重复，再占用名额与去重键。[UP-063](../references/upstream-issues.md#up-063) 防止未展示的条目挡住后续结果。
- [policy.rs:L826-L833](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L826-L833) 的原始截断函数保留前 200 个 Unicode 标量并在超长时追加三个点。对[实际生成的模板](../../packages/service-memory/src/policy-hints.ts)，[UP-062](../references/upstream-issues.md#up-062) 在 200 个标量内保留行动、原因摘要和结尾理由，过长域名保留首尾并以三个点连接。按最终文案去重，因此只在中段不同的两个长域仍可能只显示首条。审计和 `domain` 字段都保留全名。标量裁剪可能切开字素簇。
- [UP-064](../references/upstream-issues.md#up-064) 的 `verify` 与原始返回值一致。`untrustedEvidence` 来自最低有效来源，降级在评分时已完成。提示仅用于检查，不改召回、不写记忆、不接入模型或执行任何建议。暂未实现对单条提示的独立撤销、持久化与跨进程恢复，`policy.rs` 仍为 `partial/temp`。

## 可重复证据

基线 `ee7eef5`。按[固定重放命令](../../scripts/fixtures/README.md#phase-4-策略浮现)，Rust 1.100.1、`739081e6`，1 与 4 线程输出相同。32 组[展示原语](../../packages/service-memory/tests/policy-surface.test.ts)含 80 条原始输入、55 条输出，另以 9 组[完整发现](../../packages/service-memory/tests/policy-presentation.test.ts)验证实际记录到展示。超长域和超额去重分别留原版观测，不计入 41 组等价样本。

`pnpm exec vp test run policy causal concept` 与 `pnpm run verify`。Node 26.15、Chromium 156 复跑候选相邻位、空预算、撤销补位、同域同因抑制、命名空间与长非 BMP 字符。未评估真实产品的建议有用性、全局多租户视图或持久化生命周期。

## 回滚与复查条件

可停用对外筛选，继续内部只读审计。只有复核阅览授权、撤销状态与分发目的后才允许新增全局入口。更改名额、低信任标记或模板长度时，重跑同文、异文、跨域补位和可见文字冲突样本。
