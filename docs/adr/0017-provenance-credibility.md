# ADR 0017 · 按证据来源重排已选中的召回页

状态：采纳

## 背景与约束

`7904d60` 已提供[时态读取与强化](0016-temporal-recall.md)。TASK-3.14 继续移植 [credibility.rs](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/credibility.rs#L7-L339)。上游的域名评分、记录来源类别与[召回信任](0015-recall-trust.md)分别回答不同问题。把这几种分数混在一起会重复惩罚同一条记录，也会改变哪些记录被激活。

## 候选与取舍

| 选择                                   | 收益                                         | 代价与结论                                           |
| -------------------------------------- | -------------------------------------------- | ---------------------------------------------------- |
| 在召回主流程统一乘以域名信誉和来源系数 | 所有查询复用同一排名                         | 重复折减，改变原来的候选集、强化顺序和默认行为。放弃 |
| 直接对普通 K 条召回结果排序            | 方便处理已有页面                             | 保留为只读工具。查询时还须复现结构化召回的候选预算   |
| 在时态内存层增加显式的来源查询         | 保留结构化候选、原页激活与最终排序的先后关系 | 每次显式查询都会激活，重复展示应复用结果。选择此项   |

## 决策与非目标

1. [SourceCredibility](../../packages/service-memory/src/credibility.ts) 独立维护本地覆盖表。域名按上游字符串规则切分，查精确覆盖、内置项和最后两段对应的内置父域，缺省为 0.5。覆盖键只转小写，读取覆盖表返回副本。公开输入限合法 Unicode 和有限数值。比如 `github.com:443@not.example` 会被识别为 `github.com`。此启发式不得用于校验来源、鉴权或允许网络访问。
2. [来源分类](../../packages/service-memory/src/credibility.ts)先看后果支持或反驳标签，再读 `cuProvenance` 的非空行，最后看 `sourceType`。执行痕迹优先于外部来源和模型描述。`tool:check` 触发执行证据，`tool/check` 仅为外部来源。`model:source` 与分两行的 `model`、`source` 分类也不同。宿主按命名空间与 ID 提供可信快照。`remember` 继续拒绝内部标签与元数据。宿主负责分配或校验 ID，先完成带证据的可信写入，再允许外部写入。否则抢先占用预配 ID 的正文会继承对应证据。
3. [Forma 编排](../../packages/service-memory/spec/memory.lisp)在 `makeTemporalMemory` 上提供 `recallProvenanceRanked`。用 Effect 时钟取得业务时点，按照[结构化候选预算](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L3725-L3789)取 `min(2K, 100)` 个候选，再取 K 条。先按这一页的原始顺序激活前十条，再按[上游调整逻辑](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L3002-L3047)将基准分乘以 1.3、1 或 0.7，按 `f32` 舍入并夹到 [0, 1]。同分保留原顺序。结果含 `record`、`baseScore`、`kind`、`score`。域名信誉不参与这次乘法。
4. [makeProvenanceRanker](../../packages/service-memory/src/provenance.ts) 可单独重排已有页面，不查库、不激活、不修改输入。时态层的激活仍以同步发布为提交点，发布后取消不会回滚。尚未实现结构化缓存、会话、四层认知重排或后果采集 API。本轮只将 `credibility.rs` 标为 `aligned`，`aura.rs` 与 `consequence.rs` 保持 `partial/temp`。

## 可重复证据

- 按[生成说明](../../scripts/fixtures/README.md)用 Linux x64 和 Rust 1.100.1 对固定提交 `739081e6d9c5ed3b1411f97ac27ea663be36e29f` 双跑，两份输出各自逐字节相同。执行 `pnpm run build:packages`、`pnpm exec vp test run packages/service-memory/tests/credibility.test.ts packages/service-memory/tests/provenance.test.ts` 及 `pnpm run test:packages`。
- Node 26.15.0 与 Chromium 156 各回放 71 组原始样本，数值、类型和顺序零偏差。[核心测试](../../packages/service-memory/tests/credibility.test.ts)含 4 组域名操作共 89 次查询、36 组标记共 396 个调整分和 23 组存储记录。[整页测试](../../packages/service-memory/tests/provenance.test.ts)含 8 组公开召回，覆盖 20 条写入和 17 个命中。其中 5 条来自 Rust 的真实后果采集，TS 用受信存储导入采集后的记录。
- `quartz cedar` 查两条时，记录报告以 `0.27876344323158264` 超过经折减的草稿 `0.23799997568130493`。只查一条时报告无法进入重排。另一组查三条的反例中，直接查询 K 条会得到两个 `0.2212408035993576`。先取六条再截断，第二和第三项与 Rust 的 `0.3327461779117584`、`0.330976277589798` 一致。重排可把原第十一条提到第一，但它不会因此得到激活。
- 对照页关闭扩散和时效加成，最低强度为 0，不启用向量。该对照不证明多次查询的缓存命中、会话副作用或真实模型的表现。

## 回滚与复查条件

调用方可恢复原有查询，或者仅对已有页面调用只读工具，无需修改存储。未来引入结构化缓存、认知重排、后果采集或持久化来源时，重新核对候选预算、可信写入、激活次数和同分次序。若出现越域、误认来源或分数漂移，停用该入口，保留反例并重新导出上游样本。
