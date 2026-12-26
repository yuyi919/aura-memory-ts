# ADR 0069 · 阻止已证伪证据产生正向建议和反馈

状态：采纳

## 背景与约束

TASK-5.39 复核 [ADR 0068](0068-winner-concepts.md) 之后的另一条路径。概念不参与时，策略也可以由因果模式直接生成。[belief.rs:L168-L206](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L168-L206) 把外部证伪与群体共识分开。[UP-109](../references/upstream-issues.md#up-109) 和 [UP-110](../references/upstream-issues.md#up-110) 表明原版可以在证伪状态没有解除时继续建议同一行动并给两端加分。

## 候选与取舍

- 直接删除记录或因果模式会丢失反证及风险信号，还会改变其他结果的竞争分母。保留原始因果、竞争关系和负向信号。
- 仅拦截展示无法阻止正向提示压制风险建议，也无法拦截 [belief.rs:L1918-L1959](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1918-L1959) 的独立因果加分。选择在解决策略冲突前拦截正向提示，并在反馈计算前移除对应的单独加分。
- 强制所有历史调用补交世界判定会改变已有输入约定。为 [`PolicyInput`](../../packages/service-memory/spec/memory.lisp) 增加可选 `verdicts`，使用 [ADR 0068](0068-winner-concepts.md) 已有的 `WinnerVerdict`。记录自身的标记始终检查。代价是低层调用方省略判定时，服务无法获知仅存于宿主的证伪。

## 决策与非目标

1. [策略输入](../../packages/service-memory/src/policy-input.ts) 如含外部判定，必须由当前域、信念版本与胜出假设逐项定位。不可只传部分已证伪项，未决目标也不接受判定。与 [赢家投影](../../packages/service-memory/src/winner-verdicts.ts) 共用校验。先复制判定，拒绝继承字段、访问器、`undefined`、重复、跨域和过期目标。只在没有外部判定时允许省略该字段。调用方必须提供真实、最新、同一时点的证据和判定，并持久保留历史证伪。
2. 在原因和结果两端检查胜出假设的全部原型，以及实际参与因果边的记录，包括未归组端点。任一赢家判定为 `Refuted`，或任一相关记录含 `consequence-refute`，即限制整条模式。即使相关记录还带支持标记或该信念已被确认，记录级反驳仍有效。`EvidenceDebt` 不等于证伪，可生成待查线索。声称已核实的稳定概念若引用显式待核或已证伪赢家则拒绝。保留 [ADR 0037](0037-scoped-concept-discovery.md) 对标明未核实概念的排除。
3. [提示构造](../../packages/service-memory/src/policy-hints.ts) 在冲突压制前移除受限的 `Prefer` 和 `Recommend`，保留 `Avoid`、`Warn`、`VerifyFirst`。审计、展示和撤回读取同一份来源。人工撤回仍按 [ADR 0054](0054-policy-retraction.md) 在冲突处理后执行。
4. [反馈预览](../../packages/service-memory/src/causal-history.ts) 不从受限的稳定或候选模式给任一端加分。保留拒绝模式的负向压力和风险提示反馈。原始因果计数、分数、稳定次数、纠错历史和其他模式不随判定重写。不增加原版错误的运行时开关，不改变 [ADR 0066](0066-layer-feedback.md) 的单精度公式。不从分数反推真伪。

## 可重复证据

基线 `75b5732`，上游 `739081e6`，Rust 1.100.1。按[复现说明](../../scripts/fixtures/README.md#phase-4-策略与世界判定) 以 1、4 线程重放 [41 组正常样本](../../fixtures/golden/phase-4/policy-verdicts.json)。核对 136 条显式边汇总、39 个提示的动作及数值、82 个反馈目标及 158 条明细。原始 ID 由真实关联验证，按原因与结果、来源种类对照随机身份。另存 [8 组诊断](../../fixtures/golden/phase-4/policy-verdict-issues.json)，包括基线、单端和双端证伪、矛盾标记与负向结果。

运行 `pnpm exec vp test run policy-verdict winner-concepts layer-feedback` 与 `pnpm run verify`。Node 26.15 和 Chromium 156 检查实际导出、显式可信孤立端点、风险压制、独立撤回、错误判定与来源。未验证宿主授权、跨重启判定的取得或真实用户建议质量。

## 回滚与复查条件

若无法核实判定来源，停用相关提示和反馈，保留原始观察。加入新的行动、改变证伪解除方式、允许增量补交判定或改变反馈方向前，复查每类风险提示、单端证伪、压制次序、跨轮身份和撤回。
