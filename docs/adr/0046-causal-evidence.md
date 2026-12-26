# ADR 0046 · 因果证据分开判断重复性、竞争占比与标签

状态：采纳

## 背景与约束

TASK-5.2 要求同域、至少两条支持、竞争占比不超过一半。[结构化结果](0045-outcome-signals.md)中一条记录可能提供多票，无法代替边数。[causal.rs:L701-L729](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L701-L729) 的模式状态与 [causal.rs:L188-L222](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L188-L222) 的标签独立生成。单独显示标签会让被拒绝的模式看起来像可用事实。

## 候选与取舍

- 直接暴露两个原版分类入口，调用成本低。它们对同名参数使用不同单位，也都没有检查支持数和模式状态，见 [UP-039](../references/upstream-issues.md#up-039)。
- 只按强度输出标签会接受高分孤例，丢掉竞争与冲突证据。把每个问题都变成运行时的兼容开关，会让不同消费者得到相反结论。
- 采用单个评估入口。模式调整有限的证据条件，共用数量下限和标签规则。底层比例、分数门槛与分类逐项核验，上层执行[事实保留约束](0029-fact-preservation.md)。

## 决策与非目标

- [`assessCausalEvidence`](../../packages/service-memory/src/causal-evidence.ts) 读取可信、已去重、同一命名空间的单个模式统计。显式支持加时间支持得到支持数。当前模式的支持和其他结果的显式支持合计最多 5,000。上游 [causal.rs:L805-L882](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L805-L882) 和 [causal.rs:L891-L943](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L891-L943) 只对时间边计数封顶，TS 依 TASK-5.2 在投影入口对两类边的合计设限。归一化整数负零，确保支持数和零占比均返回正零。时间桶数、签名种类和竞争结果种类分别受对应边数约束。没有支持边时拒绝非零分数和信号。计数投影无法自行验证来源、记录独立性或全域配额。
- 仅收 `[0,1]` 的 `normalizedLift` 和 `strength`。原始提升度由评分方封顶 5 后除以 5。所有计数比值和阈值按 f32 比较。[causal.rs:L1068-L1117](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1068-L1117) 的竞争数为同一原因指向其他结果的显式边数。`competitionRatio` 是竞争数除以支持与竞争之和，无边为 0。`explicitDominance` 是当前显式支持占全部显式支持的比例，无显式边为 1。`competitionMet` 还包括对应模式的一致性条件。该比例未观察移除原因后的结果。
- [causal.rs:L1284-L1403](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1284-L1403) 中默认 `StrictRepeatedWindows` 要求至少两条显式边或两个不同的 24 小时时间桶。多种显式结果竞争时显式优势须严格大于 0.70。两条以上显式支持且效果签名不唯一时，只有至多一种显式结果，或正负权重都至少为 2，均会阻止晋级。
- `TemporalClusterRecovery` 可额外接受同桶的至少两条纯时间边，要求无竞争、单一签名、正向有票且负向无票。`ExplicitTrusted` 有显式边时放宽重复条件与签名、优势限制，拒绝正负同时出现。即使如此，[UP-040](../references/upstream-issues.md#up-040) 规定三种模式都须有至少两条支持边。`repeated` 表示模式的重复条件通过与否，数量下限单看 `supportMet`。所有模式都强制竞争占比 ≤ 0.5。
- 门槛通过后，强度 ≥ 0.75 为 `Stable`，≥ 0.5 为 `Candidate`，否则 `Rejected`。原始分类先比较竞争占比，超限为 `precedes`，随后负向占优为 `refutes`，提升度 > 0.2 为 `causes`，其余为 `enables`。业务输出缺少支持数或重复证据时置空，拒绝时至多保留 `precedes` 作为弱提示。[UP-041](../references/upstream-issues.md#up-041) 要求 `causes` 还需正向占优。状态只描述此评分规则下的稳定程度，任何标签都不足以证明干预效果。
- 不改变默认召回、写入、维护或建议。本轮仅处理固定大小的统计输入，尚未从记忆抽边、计算强度、保存失效状态或执行策略。`causal.rs` 仍属 `partial/temp`。

## 可重复证据

- 按[重放步骤](../../scripts/fixtures/README.md#phase-4-因果证据)在 Linux、Rust 1.100.1、固定 `739081e6` 上运行 1 与 4 线程，输出一致。52 组评分后输入覆盖三种模式、四种原始标签、竞争平分、显式优势等于阈值以及 0.2、0.5、0.75 的相邻 f32。比例位值、门槛、状态、内部分类零偏差。12 组观察单列，含 10 次公开发现，保留全部原始结果。
- `pnpm exec vp test run causal-evidence causal-safety outcome` 与 `pnpm run verify`。Node 26.15 和 Chromium 156 运行[原版对照](../../packages/service-memory/tests/causal-evidence.test.ts)与[业务反例](../../packages/service-memory/tests/causal-safety.test.ts)，覆盖孤例、极性相抵、时间簇、信任选项、超预算和畸形输入。未验证自动因果推断质量。

## 回滚与复查条件

停用此只读评估即可。接入评分时必须用原始记录重新核对签名、计数和归一化。用于策略或重排前须重新确认来源、时效、失效标记及缺少标签时的降级路径，并重放三项问题观测。
