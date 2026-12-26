# ADR 0042 · 语义查询只追加新的扩展项

状态：采纳

## 背景与约束

TASK-5.12 收口 TASK-5.1 的统一查询辅助。[semantic/mod.rs:L24-L74](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/mod.rs#L24-L74) 组合[日期](0039-semantic-calendar.md)、[同义词](0040-semantic-synonyms.md)和[概念层级](0041-bounded-concept-hierarchy.md)。原版 [semantic/mod.rs:L78-L118](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/mod.rs#L78-L118) 声明并集，实际重复拼接原文，[UP-036](../references/upstream-issues.md#up-036) 表明无新增词时也能让短查询与自身的 SDR 完全不相交。按 [ADR 0029](0029-fact-preservation.md) 只修正上层组合，保留底层数值对照。

## 候选与取舍

- 直接连接两种现有整段输出会再次注入原词。对最后的字符串按词去重又会抹掉使用者有意输入的重复、大小写与内部空白。
- 对各路 SDR 直接按位合并，需要另定分区、容量及权重规则，也会改变调用方原有的编码选择。
- 选择返回解析结果、增量列表和可选组合文本。原有逐词工具仍可单独使用。只有原输入中的词能触发查找，避免额外引入二次扩展。

## 决策与非目标

- [`SemanticEnhancer`](../../packages/service-memory/src/semantic-query.ts) 使用 Forma 声明的可选配置和结果类型。构造时只接收普通对象和无原型字典，再校验并冻结配置。全可选 Schema 单独使用时会把 Map 等容器当成空对象，导致关闭开关的请求失效。配置只读取一次，各实例独立。[semantic/mod.rs:L120-L149](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/mod.rs#L120-L149) 的词对和上位关系通过 `synonyms.addPair` 和 `concepts.addRelation` 登记。执行 Effect 时读取实例当时的词表。日期功能沿用 `resolveTemporal`，开启时只取一次时钟，关闭时原样保留输入。偏移必须是绝对值小于 1,440 的整数分钟。
- 三项默认开启。从 `resolved` 按 Rust 空白边界获得原词，先按序取每个原词的前 5 个直接同义词，再向上查 3 跳，两项上限独立可调。每个原词先截断再做全局去重，已在查询里的词也占用该词的原始配额。词表和层级返回固定小写，追加项按标签首次出现排序。多词标签保留为一个条目，用单个空格规范其内部空白，若在原文中已连续完整出现则跳过。
- `text` 保留原文内部空白、原词重复和拼写，仅去掉 `resolved` 首尾的 Unicode White_Space。没有新增项时，两种尺寸和分区的 SDR 均不变。有增量时，拼接仍会产生跨边界的字符窗口。调用方可只使用 `resolved` 或自行分配 `additions`。该辅助不会重建索引、读取存储或自动改变召回。`semantic/mod.rs` 计为 `partial/temp`，不增加兼容缺陷的实现。

## 可重复证据

- 按[原版双跑与评测命令](../../scripts/fixtures/README.md#phase-4-统一语义查询)使用 Linux、Rust 1.100.1、`739081e6`。1 和 4 线程输出相同。8 个正常样本的组合结果零偏差。14 个反例单列，原始文本的激活数和 f32 相似度位值全部对齐。`today car` 覆盖八种开关组合。
- `pnpm exec vp test run semantic-query` 和 `pnpm run verify`。Node 26.15 与 Chromium 156 实跑 [兼容对照](../../packages/service-memory/tests/semantic-query.test.ts) 与[业务不变量](../../packages/service-memory/tests/semantic-query-safety.test.ts)，覆盖时钟、非法配置、词表隔离、多词标签和零配额。
- [完整词表组合](../../packages/service-memory/tests/semantic-query-defaults.test.ts) 用两份固定 Rust 直接邻居表独立推导预期集合。412 个不同词头各自与其大写形式一起输入，组合 6 种深度和 4 个配额，9,888 次核对未出现额外词、漏词或重复词。多词标签作为输入时仍按空白拆分。
- 现有 40 条合成记忆、21 个查询中，关闭日期解析后仅 q07、q14、q18 和 q21 出现新词。BM25 首位直答保持 15，前三名顺序未变。三路融合中 q07 的 m04 从第二升至第一，q18 的 m39 被辅助材料 m29 挤到第二。首位直答保持 17，Recall@3 均为 0.8571，nDCG@3 从 0.84643 到 0.84652。样本很小，未验证真实请求、时间相关查询的检索质量及大词典吞吐。

## 回滚与复查条件

停止调用入口即可回退。调整默认配额、时间解析、文本拼接或接入检索前，复跑原始对照和业务不变量，并单列首位回退的查询。扩大相关性样本后再决定是否启用自动扩展。
