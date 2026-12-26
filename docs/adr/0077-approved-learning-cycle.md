# ADR 0077 · 以明确审批预览词表学习周期

状态：采纳

## 背景与约束

TASK-5.47 衔接 [ADR 0075](0075-learned-map-projection.md) 的可恢复词表和 [ADR 0076](0076-learning-gap-evidence.md) 的候选证据。[learner.rs:L498-L541](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L498-L541) 直接合并并保存共现候选。共现无法证明同义，自动应用可能误改后续检索。维持 doc-1 的 SELECTIVE 范围，不改变默认流程和存储契约。

## 候选与取舍

- 自动应用全部无冲突候选最省交互，但反义词也能同时有三条共现证据。由外部直接提供分数或只批准 token 又可能在证据变化后误用审批。
- 选择 [显式批次预览](../../packages/service-memory/src/learning-cycle.ts)。重新计算当前窗口，按键、目标、来源、精确分值和完整缺口字段校验审批子集。额外计算一次换取对当前证据的核验。候选过多导致缺口截断时整轮拒绝，避免漏掉同分反例。
- 正常数值按 Rust 验收。对相反目标、种子和不稳定的淘汰顺序保留独立对照，统一执行安全规则，不提供另一条合并路径。

## 决策与非目标

1. [契约](../../packages/service-memory/spec/memory.lisp) 要求授权窗口、旧快照和明确审核单。相同 namespace 和有限非负 Unix 秒，周期计数是十进制 u64 字符串，须精确匹配，首次可从 0 秒开始。后续时间严格递增，不能早于种子。使用 [原有快照检查](../../packages/service-memory/src/learned-map.ts)，旧状态已超容量时整批拒绝。拒绝计数溢出、无效配置、重复或伪造的审批和对歧义候选的审批。
2. 按 [learner.rs:L787-L829](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L787-L829) 和 [UP-131](../references/upstream-issues.md#up-131)，同词不同目标只列入冲突，旧项按未确认处理，未必立刻停用。新项只取获准候选，观察数为 1，发现与确认时间均为当前时间。已有同目标普通项保留发现时间，确认时 f32 加分（默认 0.15，上限 1），不同来源改为多来源。[UP-132](../references/upstream-issues.md#up-132) 手动种子的所有字段保持原值。
3. [learner.rs:L832-L875](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L832-L875) 每周期对未确认非种子乘 f32 衰减系数（默认 0.92），严格低于 f32 的 0.05 时移除。空审批仍会产生一次衰减。容量为 0 至 50,000，默认 50,000。[UP-134](../references/upstream-issues.md#up-134) 只淘汰非种子，置信度相同时保留旧项优先，再优先保留 UTF-8 键较小的项。回报的是裁剪前新增数、移除前衰减数和裁剪后的启用数。[UP-133](../references/upstream-issues.md#up-133) 启用门槛默认 f32 的 0.3，含等号。返回冻结的下一快照和可核查的冲突、保护、过期与淘汰记录。
4. 只对给定数据判断一致性，不认证审批人或记录内容。周期号不唯一标识快照，候选字段也无法标识整批文本。授权者负责绑定原文与版本、确认同义、跨轮去重、原子发布、撤销及来源治理。没有自动订阅、定时调度或隐式写入。沿用候选成本，另有词表排序 O(n log n) 和临时复制，无墙钟保证。

## 可重复证据

基线 `c4d5484`、上游 `739081e6`。按[固定重放步骤](../../scripts/fixtures/README.md#phase-4-批学习的审批与衰减) 在 1、4 线程下运行，两个 JSON 各自逐字节一致。[34 组、124 周期](../../fixtures/golden/phase-4/learning-cycle.json) 对照新增、确认、衰减、启用、周期计数和每条有序映射的来源、f32 位型、观察次数，逐轮重新载入，零偏差。Rust 用墙钟范围断言，TS 单独检查受控时间。首轮发现容量为 0 仍容纳两条种子的三周期样本属于 [UP-125](../references/upstream-issues.md#up-125)，保留全部输出并单独断言拒绝。另有 [4 条诊断](../../fixtures/golden/phase-4/learning-cycle-issues.json) 和重复的同分实验。

`pnpm exec vp test run learning-cycle learning-gaps learned-map` 通过 233 项。`pnpm run verify` 包含常规对照、[业务反例](../../packages/service-memory/tests/learning-cycle-safety.test.ts)、独立消费与浏览器打包。另将两份新测试的入口切换到 `dist/index.mjs`，通过临时断言脚本执行 `node "$work/test.ts"` 和 `pnpm exec vp build "$work" --target es2023 --base ./ --outDir "$work/dist"`，用 HTTP 与 Playwright 检查输出及页面异常。实测 `PASS Chromium 156.0.8078.79 and Node output identical 45`，含样本的浏览器脚本 SHA-256 为 `4aed049487d31d6a534da06e7a9a9c3b897bb9f693d56d52ec0f11e569d99989`。浏览器实跑未纳入 CI，未验证外部审批可信度或并发落盘。

## 回滚与复查条件

丢弃预览并保留输入快照即可回退。引入自动应用、变更启用或衰减规则、接入外部存储前，重新验证撤销、同义证据、跨版本审批与并发写入。
