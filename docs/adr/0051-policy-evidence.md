# ADR 0051 · 策略准入保留支持下限，零置信度参与评分

状态：采纳

## 背景与约束

TASK-5.3 规定策略提示至少需要两条支持和 0.65 的因果强度。[policy.rs:L28-L41](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L28-L41) 另有策略分的阈值。需要分清没有资格生成提示、策略评分不足和来源只允许核验三种情况。[ADR 0046](0046-causal-evidence.md) 已定义因果门控，[ADR 0050](0050-causal-history.md) 负责人工失效。

## 候选与取舍

- 直接沿用 `ExplicitTrusted` 的所有旁路，能重放单边推荐，但会把一次观察的多个信号当成充分证据。完全禁用该模式又会失去小语料中用户明确声明关系的用途。
- 以零值表示缺失，代码短但可能提高已知低置信度。按信念实际存在性求平均，只需要两个可空字段。
- 选择复用因果门控，统一建议下限，保留模式内允许的其他差异。先校验单模式数值与类别，单独验证记录投影、文案、冲突及浮现。

## 决策与非目标

- [`assessPolicyEvidence(input, mode)`](../../packages/service-memory/src/policy-evidence.ts) 是评估来自同一有效模式的已核实汇总值的纯函数。输入包括 `causal`、时间一致性、效果稳定性、两端已决或单例信念的置信度、唯一来源记录的平均置信度和最低有效来源标签。调用方必须保证授权、同域、来源完整与当前未失效。此函数无法从汇总值认证来源，不可直接信任外部提交的分数。
- 默认 `StrictRepeatedWindows`。[policy.rs:L286-L347](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L286-L347) 与 [UP-055](../references/upstream-issues.md#up-055) 统一要求因果门槛通过、总支持至少两条且 f32 强度至少 0.65。原因信念置信度缺失时，仅允许有显式关系的 `ExplicitTrusted`。`TemporalClusterRecovery` 单桶放宽受纯时间、多条、无竞争、单签名和单向正信号约束。更严格的同因显式反证与混合极性规则复用 [ADR 0046](0046-causal-evidence.md)。不合格返回 `null`。
- [policy.rs:L442-L497](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L442-L497) 按正负票取严格多数且至少两票，否则中立。极性由[结构化信号](0045-outcome-signals.md)决定，不能当作独立记录数。强度达到 0.75 时正向为 `Prefer`、负向为 `Avoid`，其下分别为 `Recommend` 和 `VerifyFirst`，中立为 `Warn`。[policy.rs:L546-L560](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L546-L560) 与 [ingress.rs:L88-L96](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/ingress.rs#L88-L96) 令低于 `recorded` 的来源一律降到 `VerifyFirst`，未知标签同样受限。降级只改变行动类别。
- [UP-056](../references/upstream-issues.md#up-056) 以 `null` 表示缺失。若两端均有信念，以 f32 相加除二。若仅一端有信念，直接采用其值，包括 0。两者均缺失才用记录均值。
- [policy.rs:L592-L608](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L592-L608) 的效用为效果稳定性乘时间一致性，两个输入均在闭区间 `[0,1]`。风险为因果强度乘负向 0.8、中立 0.3 或正向 0。策略分按因果强度、置信度、效用、时间一致性顺序以 0.35、0.25、0.20、0.20 加权，每次运算按 f32 舍入。风险单独呈现。[policy.rs:L402-L420](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L402-L420) 的分数达到 0.75 为稳定，达到 0.5 为候选，否则返回带评分的拒绝结果。
- 当前没有生成建议文本、访问宿主、读写记忆或改动召回。完整提示仍须从可信快照重建最弱来源、检查失效、处理冲突并应用浮现限制。`policy.rs` 仍为 `partial/temp`。

## 可重复证据

基线 `c965c38`，[Rust 重放](../../scripts/fixtures/README.md#phase-4-策略证据)固定 `739081e6`、Rust 1.100.1。50 组公开策略发现使用单个注入的已评分模式，16 组未生成，29 稳定、4 候选、1 拒绝。另从实际记录双层发现取得 3 组问题观测。1 与 4 线程结果相同。12,288 个扩展输入只扫描数值和准入，不计入固定样本。

`pnpm exec vp test run policy causal outcome` 和 `pnpm run verify`。Node 26.15 与 Chromium 156 复跑[原版评分](../../packages/service-memory/tests/policy-evidence.test.ts)、[端到端反例](../../packages/service-memory/tests/policy-gates.test.ts)与[判定不变量](../../packages/service-memory/tests/policy-evidence-safety.test.ts)。未测试真实用户偏好或建议质量。

## 回滚与复查条件

停用数值入口不会影响记忆和召回。若要调整模式或门槛，须重新执行上下邻值、单边、零置信度与来源降级检查，并复审后续建议的适用范围。
