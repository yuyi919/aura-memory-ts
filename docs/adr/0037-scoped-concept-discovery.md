# ADR 0037 · 从同域有效信念发现可追溯的概念

状态：采纳

## 背景与约束

TASK-5.6 先交付 TASK-5.1 的标准发现路径。上游 [concept.rs:L60-L79](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L60-L79) 的枚举默认值为 SDR，但 [concept.rs:L302-L311](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L302-L311) 和 [concept.rs:L1177-L1181](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L1177-L1181) 的引擎构造器实际启用规范词项 Jaccard。按 [ADR 0036](0036-scoped-world-verdict.md)，共识与事实判定必须分开。按 [ADR 0029](0029-fact-preservation.md)，已确认的原版问题只保留对照与修正。

## 候选与取舍

- 直接从全文召回结果生成概念会漏掉信念的稳定性和外部判定。改用宿主提供的同域信念投影、关联记录与业务时点，拒绝缺失来源、无效时间和跨域混入。
- 用 SDR 直接聚类会改变默认结果。使用 [concept.rs:L891-L1000](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L891-L1000) 的标签限制与规范词项相似度，复用已验证的 SDR、XXH3、单精度对数和 Unicode 表。受限分区内用并查集合并相连信念，无新增包。
- 保留所有证伪来源会重现 [UP-026](../references/upstream-issues.md#up-026)。只接受已确认来源又会删掉未核实的探索线索。选择先剔除证伪，未核实 ID 随候选返回。
- 面对 [UP-027](../references/upstream-issues.md#up-027)，按 ID 排序后固定保留一簇仍会丢失另一簇。追加来源后缀会改变身份规则，自动合并会越过标签限制。重复 ID 直接报错，由调用方核实来源。

## 决策与非目标

- [`discoverConcepts`](../../packages/service-memory/src/concept.ts) 只接受一个已授权域的快照，按 `[validFrom, validUntil)` 核对全部记录。显式给出信念 ID、语义类型、信念标签、共识状态、外部判定、连续稳定次数、置信度、支持量和来源 ID。信念标签对应上游标准键中的标签列表，记录标签独立决定是否允许连接。调用方须从同一授权时点提供一致的判定与来源。
- 只选 `singleton` 和 `resolved`，稳定性至少 2，单精度置信度至少 0.55。去除语义类型的数字子簇后缀再分区。每区至多 80 个，超过时按稳定性降序再按 UTF-8 ID 升序保留。未超限时按 UTF-8 ID 升序固定原版散列表遍历。先截断再编码。每区最多比较 3,160 对规范词项集，输入验证、文本和每条信念的记录数另计。
- [concept.rs:L1770-L1825](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L1770-L1825) 按 UTF-8 字节长度、停词、领域等价词和词干归一化，合入小写标签。Jaccard 至少 0.12 且两侧记录标签有交集或一侧无标签才连边。相似度统计先于标签检查。按连通分量建立候选，单例不输出。核心词、外层词按去重后的文档频率分别取 `≥ 0.70`、`[0.20, 0.70)`。
- 标准记录按常规 SDR 区编码，信念中心取其位集合并集。逐步单精度运算，按 [concept.rs:L647-L672](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L647-L672) 对 `min(ln(1 + 支持总量), 1)`、平均置信度、`平均稳定性 / (平均稳定性 + 3)`、簇内平均 Tanimoto 分别赋权 0.35、0.25、0.20、0.20。达到 0.75 为稳定，达到 0.50 为候选，其余为拒绝。保留拒绝项供检查。键使用小端位编号和 XXH3 签名，输出按键排序。
- 仅返回派生结果，不写记录或后台状态。不推断授权、胜负、时点或外部真伪，不做展示配额、召回重排、持久化、实验聚类模式或宿主自定义 SDR。`concept.rs` 保持 `partial/temp`。

## 可重复证据

基线 `7db8198`，固定上游 `739081e6`。按[复现说明](../../scripts/fixtures/README.md#phase-4-概念发现)在 Linux x86-64、Rust 1.100.1 双跑。31 个公开引擎样本和 12 个词项样本逐字段一致，4 个证伪观察与 64 次来源覆盖观察独立统计。`pnpm exec vp test run concept` 同时覆盖乱序、80/81 边界、重复证据与[独立业务测试](../../packages/service-memory/tests/concept-safety.test.ts)。在 Node 26.15.0 与 Chromium 156 复测。未以此推断真实分布下的概念质量或大规模整体内存上限。

## 回滚与复查条件

出现来源不完整、标识冲突或分区超限，停止消费该批结果并复核原始投影。更换上游、词表、数值平台或 SDR 分区时重放真值和问题样本。引入展示或重排时独立检查域、证伪与限额。
