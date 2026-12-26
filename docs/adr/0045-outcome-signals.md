# ADR 0045 · 因果和策略共用结构化结果信号

状态：采纳

## 背景与约束

[causal.rs:L1423-L1434](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1423-L1434) 和 [policy.rs:L469-L485](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L469-L485) 都按效果记录读取 [outcome.rs:L19-L82](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/outcome.rs#L19-L82)。一条记录可能同时支持和反驳某个判断。策略需要知道两侧各自的权重。既有 `MemoryRecord` 没有完整的内部元数据，[ADR 0029](0029-fact-preservation.md) 要求保留冲突证据。

## 候选与取舍

- 从多语言关键词推断好坏会把转述、否定和对比误作事实。把信号提前合成净分会让正负各 2 和完全没有证据无法区分。
- 给所有记忆增加可写的结果字段会影响公共契约、SQLite 迁移和来源信任。现阶段只需读已经确认来源的输入。
- 采用只读投影。Forma 约束形状，TS 在一个地方精确计数。调用方负责选择同一作用域内、有来源的效果记录。

## 决策与非目标

- `Outcome` 直接使用原版 `as_str` 返回的 `positive` 和 `negative`。`parseOutcome` 在 Unicode White_Space 边界去空白，只对 ASCII 字母忽略大小写。其他有效字符串返回 `undefined`。`OutcomeClassifier` 仅规定可选宿主回调签名，核心不调用宿主。
- `recordOutcomeSignals` 按 [consequence.rs:L23-L24](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/consequence.rs#L23-L24) 逐个累加完全匹配的标签。`metadataOutcome` 映射大小写敏感的 `metadata["outcome"]` 值，解析成功后对应侧加 1。`semanticType` 严格等于 `contradiction` 时负侧再加 2。`countOutcomeSignals` 对输入逐条相加。标签重复和重复传入的记录均保留次数，权重不能解释为独立证据数。
- 拒绝非法 Unicode、非字符串、畸形投影、稀疏数组、数组元素访问器和非安全整数总和。批量读取沿用 [ADR 0038](0038-scoped-concept-surface.md) 的稳定快照约定，先复制批次数组再逐条采集记录。调用方应传普通数据，不得让访问器或代理改写尚未读取的其他记录。普通 `remember` 仍拒绝注入保留标签。此次不新增写入、统计持久化或策略执行。

## 可重复证据

- [重放步骤](../../scripts/fixtures/README.md#phase-1-结果信号) 使用 Linux、Rust 1.100.1、固定 `739081e6`。1 和 4 线程输出一致。16 个枚举输入、12 条记录、5 个批次与原始公开函数一致。原始记录另外带有键 `Outcome`，确认大小写错误的键不起作用。
- `pnpm exec vp test run outcome certainty verdict` 和 `pnpm run verify`。Node 26.15 与 Chromium 156 实跑[对照](../../packages/service-memory/tests/outcome.test.ts)和[不变量](../../packages/service-memory/tests/outcome-safety.test.ts)，包括 25 个空白码点、正文无关、冲突保留与畸形输入。未验证外部分类器的判断质量或并发写入。

## 回滚与复查条件

停用读接口不改变存量数据。接入因果或策略时必须单独检验记录归属、ID 去重和证据门槛。将来开放写入前须审查来源授权和重启恢复。
