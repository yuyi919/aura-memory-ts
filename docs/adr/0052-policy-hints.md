# ADR 0052 · 从当前证据生成可追溯的只读策略提示

状态：采纳

## 背景与约束

TASK-5.22 对应 TASK-5.3 的第一项。[ADR 0051](0051-policy-evidence.md) 固定了打分，但仅有汇总值不能识别已撤销推断、核验来源或选择原文。[ADR 0050](0050-causal-history.md) 的历史只留来源和失效信息。需要按单个授权域的当前快照生成确定性建议。

## 候选与取舍

- 接收任意 `PolicyAssessment` 或缓存的 `CausalDiscovery` 最便宜。这样允许外部抬分，也可能在人工撤销后继续发出旧提示。
- 在因果历史中保留正文与完整分数可节省重算，会扩大删除和失效范围。选择调用方传入当前只读快照，复用同一证据模式重新计算，核对来源后再过滤失效项。代价是每轮额外运行一次有界抽边和发现。
- 冲突时按提示 ID 打破平局容易复现，但改变无关标识就可能由劝阻变成推荐。保留分数高者，平分时保留谨慎方，符合[事实保护](0029-fact-preservation.md)原则。

## 决策与非目标

- 先用 [`CausalHistory.discover`](../../packages/service-memory/src/causal-history.ts) 发布当前来源，再在同一实例上调用 `policyHints(input, topology?)`。输入为同一时刻的 `window`、`beliefs`、`origins`、`concepts` 和秒数 `at`。历史不接收外部评分，也不保留提示。核验当前模式数、ID、完整键和两端记录，来源改变须重新发现。[UP-053](../references/upstream-issues.md#up-053) 的撤销在打分后、生成提示前过滤，不删掉其他模式的反证。重入更新失败，读取不改历史。
- [输入核对](../../packages/service-memory/src/policy-input.ts)要求每条记录提供同域、唯一、显式的来源及置信度。信念必须来自同一时刻的解析，按 UTF-8 顺序逐次以 f32 重算胜出假设的置信度。[policy.rs:L501-L590](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L501-L590) 与 [UP-060](../references/upstream-issues.md#up-060) 要求把实际打分来源计入信任下限。最低等级并列取记录 ID 较小者。[policy.rs:L794-L807](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L794-L807) 的概念关联仅接受同域、已核验、稳定且与胜出成员一致的候选，检查概念键字段与 ID，按原因、效果顺序去重。复用[概念评分](../../packages/service-memory/src/concept.ts)，从同次信念重新核验支持量、置信度、稳定性和抽象分。候选分别可能由按 ID 排序的种子和受 80 个名额限制、按稳定性筛选的种子产生，保留这两种实际累加顺序。概念不参与策略评分。
- [提示构造](../../packages/service-memory/src/policy-hints.ts)复用三种证据模式与 [ADR 0051](0051-policy-evidence.md) 的统一下限。[policy.rs:L636-L657](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L636-L657) 与 [UP-058](../references/upstream-issues.md#up-058) 取非空白原因标签，先按出现次数降序再按 UTF-8 升序。取前两个，以 `/` 相连，标签中的 `%` 与 `/` 分别编码为 `%25`、`%2F`。无标签留下空域，后续不得浮现。[policy.rs:L685-L725](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L685-L725) 与 [policy.rs:L826-L833](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L826-L833) 取 ID 最小的原因，超过 80 个 Unicode 标量才追加 `...`。[UP-057](../references/upstream-issues.md#up-057) 修正了无负向依据的核验文案。
- [policy.rs:L809-L824](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L809-L824) 使用命名空间、行动短名和因果完整键生成 `p-` 标识，冲突报错。[policy.rs:L732-L791](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L732-L791) 与 [UP-059](../references/upstream-issues.md#up-059) 仅比较同域且共享实际原因的相反提示。`Prefer`、`Recommend` 为正向。按域和原因预存两方最高分，正向须严格胜过反方，其他方向平手保留。按原版同时判定所有对，抑制不递归。[policy.rs:L402-L435](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L402-L435) 的平均分包含被抑制和拒绝的项，按完整键 UTF-8 升序累加。
- 这是审计快照，包括不应分发的提示。调用方负责授权、可见性、完整输入及每次变动后刷新，身份核对无法鉴别同 ID 下的内容、标签、连边或其他证据是否改变。即使键和两端 ID 相同，换边也会导致重算结果变化。概念须来自同次可信 `discoverConcepts`，不从头核实世界判定、聚类、内聚度与签名。文案含来源原文，仅作数据使用。没有执行动作、写入记忆、访问时钟、调用模型或引入持久化。浮现与配额另做，`policy.rs` 仍为 `partial/temp`。

## 可重复证据

基线 `a0bce5e`，固定上游 `739081e6`，Rust 1.100.1。[双跑命令](../../scripts/fixtures/README.md#phase-4-策略提示)以 1、4 线程重放。30 组[公开引擎对照](../../packages/service-memory/tests/policy-hints.test.ts)含 5 组无提示、22 条稳定、2 条候选、1 条拒绝、2 条抑制。原版时钟值不参与比较。另列 4 组原版问题，其中两组各重建 64 次并收集唯一结果。

`pnpm exec vp test run policy causal outcome concept`，`pnpm run verify`。Node 26.15 与 Chromium 156 运行上述对照和[独立不变量](../../packages/service-memory/tests/policy-hint-safety.test.ts)。同分冲突、来源不全、跨域、伪造概念 ID、已撤销提示与重入分别验证。独立审查发现原正例的信念统计不一致，旧概念分数可挂到新信念。已用同批实际信念重建正例，核验伪造聚合值会被拒绝。未量测真实建议质量、大库延迟或跨进程恢复。

## 回滚与复查条件

停用提示入口不改变记忆、历史与数值评估。若需缓存，必须重新核验依据变化、删除、人工撤销和跨域数据残留。接入分发时单测可信等级、去重、配额和上下文截断。
