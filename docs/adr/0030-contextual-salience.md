# ADR 0030 · 只在有相似度证据时计算显著性共鸣

状态：采纳

## 背景与约束

TASK-4.13 是 TASK-4.2 的显著性切片。固定提交 `739081e6d9c5ed3b1411f97ac27ea663be36e29f` 的 [memory.rs:L505-L519](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/memory.rs#L505-L519) 和 [memory.rs:L764-L775](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/memory.rs#L764-L775) 使用旧的 `score_text`。前者的目标共鸣另算。[salience.rs:L141-L164](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/salience.rs#L141-L164) 写明 Ψ 三项公式，但没有相似度输入，总分始终使用 1。[salience.rs:L246-L267](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/salience.rs#L246-L267) 单独提供几何平均，空输入约定返回 1，非空输入却漏乘零值。原版的两个函数没有一起进入写入流程。

依 [ADR 0029](0029-fact-preservation.md)，对数、乘方、舍入和既有无上下文结果必须可复验。显式上下文的总分独立验收。[record.rs:L110-L114](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L110-L114) 的持久权重只有 [0, 1]，不能直接使用 [0, 10] 的 Ψ 总分。

## 候选与取舍

- 总分固定用 1。缺省场景可复现，有上下文时即使完全不相关也得到同等奖励。
- 只把正值纳入乘积。`[0, 0]` 的空乘积为 1，比弱正证据得到的分更高，与几何平均定义矛盾。
- **区分上下文缺失与已知零值**。允许空列表沿用 1，非空列表包含 0 时结果为 0，正值按上游单精度顺序计算。不能接受的相似度直接拒绝。
- 用对数域几何平均可以减少超长列表的乘积下溢，但会改变已有正值样本的舍入与下溢结果。暂时保留原乘积路径。

## 决策与非目标

纯 TS `SalienceScorer` 仅接收文本、可选权重和调用方已获授权的相似度。`scoreText` 保留旧的快速重要性规则。`computeSalience` 返回强度、归一化词熵、共鸣和总分。`isSafetyCritical` 只表示命中上游高权重词表，不能替代安全策略。三者均不读取、写入或重排记忆。没有第二种运行模式。

- 强度按上游英语和乌克兰语词组累计。词边界、十进制数字和简单大小写折叠来自锁定的 `regex` Unicode 16 数据。熵独立按原始大小写和 Unicode 空白分词，依首现次序累加。保留单精度舍入，包括略大于 1 的熵。见 [UP-008](../references/upstream-issues.md#up-008)。
- 相似度必须是 [0, 1] 内的有限数，逐项转成 `f32`。先有 0 也须校验后续输入。缺省权重为 0.5、0.3、0.2，允许自定义有限 `f32`，不强制归一。分量依次加权后乘 2.5，限幅到 [0, 10] 并按原版保留两位小数，结果仍用单精度。相反方向溢出导致不定值时拒绝。见 [UP-009](../references/upstream-issues.md#up-009)。
- 为严格复现参考 Linux 构建的 `log2f` 与 `powf`，沿用 [BM25 的数值实现思路](../../packages/service-memory/THIRD-PARTY-NOTICES.md#single-precision-logarithms-and-power)，只实现所需参数域。`powf` 按参考环境的融合乘加执行，有限正常数的有效位转为 `BigInt` 精确相乘、对齐和相加，一次转回双精度。每次共鸣计算最多进行一次乘方。浏览器与 Node 不加载额外运行时。更正了高层共鸣定义，`salience.rs` 保持 `partial/temp`，不声明全文件逐行为一致。

## 可重复证据

- 见[双跑、顺序观察与数值复测](../../scripts/fixtures/README.md#phase-3-显著性)。Rust 1.100.1、Linux x86-64、glibc 2.41 与 Node 26.15.0、Chromium 156。82 组比较旧分、安全词、无上下文 Ψ 和独立正值或空列表共鸣，逐项严格相等。另存 5 组诊断，含两种累加结果与三种原版共鸣异常。对非法输入不提供旧语义。
- `pnpm exec vp test run salience`。`a b b` 熵为 `0x3f6b156f`，`[0.0957, 1]` 共鸣为 `0x3e9e63ac`，直接用 JS 数学函数再取单精度分别得到 `0x3f6b1570` 和 `0x3e9e63ab`。自定义权重的负零总分也逐位保留。
- [业务测试](../../packages/service-memory/tests/salience-context.test.ts) 中 `Hello world` 无上下文为 1.25，`[0.25, 1]` 为 1，`[0, 0.125]` 为 0.75。后两项是公式验收。`pnpm run verify` 同时检查打包与外部类型消费。

[UP-010](../references/upstream-issues.md#up-010) 记录了第一次 23,422,443 组幂扫描漏掉的 86 项列表反例。在相同二进制中切换 glibc 的 FMA 能力，旧 TS 与禁用路径一致。采用启用 FMA 的既定参考环境，避免给相同输入返回两个结果。新增 131,327 组邻域检查，仍不把抽样等同于穷举。

## 回滚与复查条件

宿主可省略上下文恢复原来的缺省公式。没有在线状态需要回滚。上游改变公式、Rust 正则数据或参考数学库升级时，重跑固定夹具与可选扫描。若要接入写入、改变乘积下溢规则或转换持久权重，先验证事实保留和排序影响。未验证不同平台 Rust 数学库的全域一致性，也未穷举幂函数的底数与指数笛卡尔积。
