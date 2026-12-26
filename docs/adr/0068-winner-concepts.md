# ADR 0068 · 用当前赢家的证据发现概念

状态：采纳

## 背景与约束

TASK-5.38 连接 [ADR 0067](0067-belief-round.md) 的同域裁决与 [ADR 0037](0037-scoped-concept-discovery.md) 的标准概念发现。[maintenance_service.rs:L351-L400](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L351-L400) 依次调用两个引擎。[UP-106](../references/upstream-issues.md#up-106) 和 [UP-107](../references/upstream-issues.md#up-107) 表明落败方能促成概念及其升格。[UP-108](../references/upstream-issues.md#up-108) 表明额外声明信念真伪仍不足以隔离已证伪的记录。

## 候选与取舍

- 使用所有原型记录可以复现原版，也会混入相反观点。完全剔除曾有争议的信念会漏掉已解决的分歧。选择按当前赢家投影，保留完整裁决用于审计。
- 允许宿主另行传入概念证据容易把上轮信念与新正文混用。由本轮信念实例私有保留解码后的赢家记录，增加与这些记录和标签数量成正比的空间。运行时不保存历史实例链。
- 只接受已确认信念会丢失可供核实的线索。根据 [ADR 0036](0036-scoped-world-verdict.md) 对每个赢家要求显式判定，允许带有核实欠账的候选。一个赢家含有已证伪成员时，直接排除整条种子。仅删除部分成员会让旧的置信度与剩余证据失去对应关系。

## 决策与非目标

1. [`BeliefRound.discoverConcepts`](../../packages/service-memory/src/belief-round.ts) 的输入是 `WinnerVerdict[]`。每个赢家在当前域、信念版本与胜出假设上恰有一个判定，未决组不接收判定。即使稳定次数不足也先验全量，拒绝重复、缺失、过期目标和访问器。ID 相同不保证证据连续，核实来源、保管历史证伪和确认判定的新鲜度仍由宿主负责。
2. [投影](../../packages/service-memory/src/winner-concepts.ts) 按顺序报告 `refutedBelief`、`refutedRecord` 和 `ambiguousLabel`。分组使用前三个非空去重标签，连边和证伪检查读取赢家的全部标签。语义类型中的冒号与井号、分组标签中的冒号和逗号、无效标识都无法无歧义地转入旧概念键，保留在原裁决和排除明细。不会把字面的 `#2` 当成引擎生成的子簇后缀。
3. 使用当前赢家的支持量、原型成员、稳定次数和置信度。保留既有标准分区、上限、聚类、词项、身份与 f32 公式。`EvidenceDebt` 来源随候选列出，不能支撑已核实策略。[策略入口](../../packages/service-memory/src/policy-input.ts) 按 [ADR 0052](0052-policy-hints.md) 核验候选成员，改用相同赢家支持量复算等级和分数，拒绝已证伪成员。低层 `discoverConcepts` 同样排除带证伪记录的来源，但手工传入的投影仍须由宿主保证胜负与支持量属实。
4. 不改变原信念的累计支持量、历史纠错和时效规则，不推定两条记录可合并，不持久化，不启用实验模式。`concept.rs` 仍为部分实现。

## 可重复证据

基线 `cd8cacc`，上游 `739081e6`，Rust 1.100.1。按[复现说明](../../scripts/fixtures/README.md#phase-4-赢家概念证据) 以 1、4 线程双跑。仅替换信念时钟。[正常样本](../../fixtures/golden/phase-4/winner-concepts.json) 共 33 组 80 轮，末轮共 60 个种子、32 次比较、23 个概念，逐项核对身份、成员、词项和 f32 位型。随机信念 UUID 通过真实赢家成员对照。另存 [3 对原始诊断](../../fixtures/golden/phase-4/winner-issues.json)，各自使用 16 个独立引擎重放。

运行 `pnpm exec vp test run winner-concepts concept policy belief-round` 与 `pnpm run verify`。Node 26.15 与 Chromium 156 复测正确性、不变性和跨层校验。额外的同键双子簇复现 [UP-098](../references/upstream-issues.md#up-098)，随机稳定次数不充当真值。尚未验证真实规模的概念精度、外部判定持久化或历史恢复。

## 回滚与复查条件

停用整轮投影，保留同域裁决与独立概念入口，只使用能核实的当前胜者证据。更改赢家定义、允许部分证伪成员、调整判定继承或改变概念身份前，重新验证三对反例、策略来源和键冲突。
