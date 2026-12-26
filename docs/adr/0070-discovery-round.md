# ADR 0070 · 在同一份证据上完成四层发现和反馈

状态：采纳

## 背景与约束

TASK-5.40 对应 [aura.rs:L6452-L6523](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L6452-L6523) 的一次发现。[maintenance_service.rs:L314-L516](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L314-L516) 在读取同一份有效记录后更新信念、概念、因果和策略，再把反馈写回信念。上游的存储操作、并行调度与计算交织。核心需在 ES2023 内复用现有算法，保留 [ADR 0067](0067-belief-round.md) 的版本、[ADR 0069](0069-policy-verdicts.md) 的证伪约束与人工纠错。

## 候选与取舍

- 分别接收五套外部输入，可能在成员、时点、来源和赢家上互相矛盾。选择从一份记录派生各层投影，只向宿主要外部证据。
- 就地更新前轮历史可以节省复制，但在无效纠错、判定错误或计算失败时难以恢复。选择复制活动来源和纠错索引，复用只读内容。代价是额外内存和多次执行现有因果校验。先保留完整校验，压力测试后再决定是否缓存。
- 对所有同键组继承波动会把旧证据的反馈带进新事实。每轮清零又会丢掉连续反馈。按 [UP-111](../references/upstream-issues.md#up-111) 只在版本及胜出假设相同的相邻两轮继承。同一组内换赢家也归零是保守选择，可能少计组内长期争议。

## 决策与非目标

1. [`DiscoveryRound`](../../packages/service-memory/src/discovery-round.ts) 是计算单个已授权域的纯 TS 算法。`at` 是非负 Unix 秒。先复制和校验记录、显式矛盾、撤回与失效目标，拒绝未来创建、跨域及时间倒退。相邻轮允许相同时点。只从已核实的矛盾记录对分割假设。证据和指令要来自可信宿主。
2. [因果和来源](../../packages/service-memory/src/discovery-input.ts) 使用半开有效期内的全部记录，信念额外检查存活、内容与标签。过期和缺席端点不建边，保留无权重的可见因果类型。沿用 `NearbySuccessors` 和 `StrictRepeatedWindows`，不启用外部嵌入或学习拓扑。`decide` 必须为本轮信念的每个赢家返回一份判定，未核实也要显式传 `EvidenceDebt`。概念、策略、展示和反馈共享同一份判定。
3. 先在前轮副本上撤回仍活动的策略提示，再使活动的因果模式失效，然后重新发现。每个目标都需精确匹配并只处理一次。提示按 [ADR 0054](0054-policy-retraction.md) 记录目标更新时间，因果记录本轮时点。缺席和恢复不撤销纠错。失败不发布新状态，不变更前轮。长期证伪、删除后的来源清理、并发分支选择和持久化由宿主管理。
4. `belief` 是反馈前的裁决。`feedback` 独立给出反馈后数值和明细。下轮从当前证据重算裁决，承接同一赢家的稳定次数和波动，禁止用反馈分替代记录分。按 [maintenance_service.rs:L244-L312](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L244-L312) [分别统计四层](../../packages/service-memory/src/layer-stability.ts)的保留、新增和移除。信念按版本 ID，其他层按当前键，排除已撤回或失效项。`churn` 为新增加移除后除以当前数量与 1 中较大者，按 f32 计算，可大于 1。`belief.report.churnRate` 只用赢家修订数作分子。
5. 本轮没有写库、后台任务、合并或跨阶段调度。维护流程编排仍按 [ADR 0004](0004-forma-effect-service-isolation.md) 接入 Forma 与 Effect。不同分支的历史不能自动合并。

## 可重复证据

基线 `ed1bfce`，上游 `739081e6`，Rust 1.100.1。按[复现说明](../../scripts/fixtures/README.md#phase-4-维护发现轮次)以 1、4 线程调用原始发现与稳定性函数，核对四个存储文件。[27 组 88 步](../../fixtures/golden/phase-4/discovery-round.json) 包含 342 条次输入、170 个信念、25 个概念、33 个因果模式、27 个提示与 120 条反馈明细的汇总。核对投影计数及所有浮点位型。持续不变的压力和[三组变更](../../fixtures/golden/phase-4/discovery-volatility.json)另测。正常组避开 [UP-053](../references/upstream-issues.md#up-053) 的过期边数。

运行 `pnpm exec vp test run discovery winner-concepts policy-verdict causal-history layer-feedback` 与 `pnpm run verify`。Node 26.15、Chromium 156 核验倒序输入、交替归零、换赢家、撤回后消失重现及分支隔离。上游随机身份、墙钟耗时、未透出的运行计数和真实授权未比对，TS 不读写 Rust 的持久化格式。

## 回滚与复查条件

可退回分阶段只读预览并保留外部纠错记录。改变跨轮身份、允许不完整证据、应用持久化或让反馈直接写回记录前，复查新旧事实隔离、外部裁决、原子提交和失效来源。
