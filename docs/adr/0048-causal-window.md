# ADR 0048 · 同域因果边先保留声明，再按近邻与总额截取

状态：采纳

## 背景与约束

TASK-5.2 需要在同一命名空间内提取因果候选，[ADR 0047](0047-causal-score.md) 依赖实际支持边。[causal.rs:L224-L232](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L224-L232) 提供全扫描和近邻两种模式，[causal.rs:L451-L462](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L451-L462) 默认全扫描。原始边数统计和方向推断存在已复现偏差，丢失或反转一条边会改变后续的支持数和竞争数。

## 候选与取舍

- 全扫描能覆盖更多晚到的记录，但只限制产出不能约束检查次数。大量同时发生的记录即使没有有效时间边，也可能进行平方级检查。
- 先收时间边再从总数中截取，会挤掉用户的显式关系。截断显式关系还会丢失竞争证据。
- 采用按域处理、声明优先、每源近邻检查不超过 16 个位置、两类边共享 5,000 条上限。显式边已超额就拒绝整批，要求调用方调整授权输入。确定顺序保证重放一致，代价是来源靠前的时间边先占预算。

## 决策与非目标

- [`extractCausalEdges`](../../packages/service-memory/src/causal-edges.ts) 接收同域的 `CausalWindow`。`records` 为已授权、可见且稳定的记录快照。`links` 可省去无关系的行，关系行的记录 ID 在域内唯一。直接父记录和类型严格为 `causal` 的目标都必须存在于快照，拒绝自指、重复键、跨域、缺失因果引用和非法权重。其他类型关系不参与因果提取。普通时间先后仍可产生时间候选。
- [UP-046](../references/upstream-issues.md#up-046) 用两端 ID 分别索引。按 [UP-047](../references/upstream-issues.md#up-047) 先收 `causedById`，再收明确有时间方向的类型关系。声明优先于时间，即使时间倒置也不自动添加反向边。直接声明可以成环，抽取不改变其方向。仅凭同刻类型关系无法定向，按无向对计入 `ambiguousPairs`。
- 可选 `CausalTopology` 只读取与本域匹配的 [Topology](0044-ordered-topology.md)。调用者负责图和记录来源一致，拓扑本身没有域标识。学习权重为 0 仍生效。无学习权重时，父链接采用效果端对原因的静态值，类型关系按 [UP-048](../references/upstream-issues.md#up-048) 先读携带该类型的效果端，再读携带该类型的原因端，缺失默认 0.5。时间边权重为 0。回传权重供检查，不纳入强度评分。
- [causal.rs:L886-L943](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L886-L943) 的近邻扫描按时间递增，同刻按记录 ID 的 UTF-8 升序。每个原因检查至多 16 个后继，包含同刻、已存在的显式边及首个超过 604,800 秒的后继。超过时窗即停。只有严格正间隔且不超过 7 天的边才可入选。`pairsConsidered` 计实际检查次数。`pairsSkippedByBudget` 计因遇到第 17 个位置而跳过的剩余位置，其中可能含窗外记录。
- [UP-045](../references/upstream-issues.md#up-045) 达到 5,000 条后继续在近邻限制内计数，`omittedTemporalEdges` 只计已通过方向、时窗和去重检查但无剩余额度的时间边。达到上限不一定发生丢弃。返回顺序统一按原因 ID、效果 ID 排序，选择顺序不变。
- 设记录数为 n，输入关系项为 m。验证和索引扫描所有输入，时间排序开销为 `O(n log n)`，随后检查不超过 `16n` 对。入选列表最多 5,000 条。上限不限制原始输入的解析内存，宿主仍须控制批量。不会查询宿主、更新图、执行建议或写入记忆。`causal.rs` 在聚合、失效与持久化交付前仍为 `partial/temp`。

## 可重复证据

- [固定重放](../../scripts/fixtures/README.md#phase-4-因果边)在 Linux、Rust 1.100.1、固定 `739081e6` 上使用 1 与 4 线程，输出一致。21 组近邻原始对照的边、f32 权重、时间和统计相同。11 组公开发现反例和 1 组权重遍历观测单列。
- `pnpm exec vp test run causal topology outcome` 和 `pnpm run verify`。Node 26.15 与 Chromium 156 运行[上游对照](../../packages/service-memory/tests/causal-edges.test.ts)、[窗口反例](../../packages/service-memory/tests/causal-window.test.ts)和[业务不变量](../../packages/service-memory/tests/causal-edge-safety.test.ts)。覆盖 7 天端点、同刻 17 后继、322 条记录、5,000 和 5,001 条显式边、零权重及跨域拒绝。未评估生产规模下滑窗偏差与吞吐。

## 回滚与复查条件

停用抽取不改变数据。接入聚合时必须保留遗漏和歧义信息，确认模式身份不因字符串分隔符混淆。放宽近邻或总额、改变方向优先级前，重跑竞争证据和状态晋级反例。
