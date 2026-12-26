# ADR 0074 · 将单域词对共现作为待审核建议

状态：采纳

## 背景与约束

TASK-5.44 按 doc-1 的 SELECTIVE 范围封装 [semantic_learner.rs:L11-L87](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic_learner.rs#L11-L87)。[aura.rs:L207-L208](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L207-L208) 声明可选学习器，[aura.rs:L1187-L1189](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L1187-L1189) 初始化为空。固定上游没有把它接入默认检索。[semantic_learner.rs:L95-L110](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic_learner.rs#L95-L110) 的单测分两次提交相同的共同激活。[synonym.rs:L24-L66](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/synonym.rs#L24-L66) 中注入即双向扩词，若将 `credit` 和 `debit` 误作同义词，后续相似性判断也会受影响。

## 候选与取舍

- 直接注入会把共现、反义和共同出现的实体当作同义。只计算静态词表会失去观察周期与增量支持。选择按域创建 [WordPairLearner](../../packages/service-memory/src/semantic-learner.ts)，保留跟踪状态，预览后由调用方逐对确认。
- 无界精确计数的存储量随不同词对数增长。以注入阈值清表可能全留或全丢。选择固定上限和按支持数选优。容量满后，新词可能在累积足够证据前反复被淘汰。返回 `limited` 提醒结果受限，不声称覆盖全部历史。
- [UP-120](../references/upstream-issues.md#up-120) 没有可对齐的重叠公式。擅自选择 Jaccard 或静默忽略配置都会让调用方误判。拒绝未定义字段。本文不改变 MinHash、SDR、RRF 或任何分数公式。

## 决策与非目标

1. [Forma 数据](../../packages/service-memory/spec/memory.lisp) 声明配置、两侧分词、词表与预览。实例、观察和词表须带同一个有效域。调用方提交已授权、有效且去重的事件。相同参数再次调用表示新事件，授权撤回须丢弃并从允许的语料重建。拒绝非数据字段、孤立代理项及不完整输入，拒绝时不推进计数或周期。
2. 复用 Rust 小写和 UTF-8 顺序。按转换后长度超过 2 字节取词，不剪裁或二次分词，额外排除纯空白。跳过自环。同一次观察内重复词、大小写变体和交换方向最多计一个无向词对，见 [UP-118](../references/upstream-issues.md#up-118)。以两层 Map 区分端点，允许词内包含分隔符。
3. [UP-119](../references/upstream-issues.md#up-119) 的处理以每次观察为单位。过滤去重后两侧词数乘积超过 10,000 则整批拒绝。支持阈值默认 3，须为正安全整数。跟踪容量为 0 至 10,000，默认 10,000。超限按支持数降序、左端再右端 UTF-8 升序保留。容量为 0 时不留词对。有证据被丢弃后 `limited` 始终为真。
4. 表内计数只增，前次入选的最弱排序键是后续的下界。直接跳过落在下界之外的新词对。仍需裁剪时对至多 20,000 项排序，最坏 `O(n log n)` 次比较。上限约束词对数量，不限制输入字节数。预览对合格词对排序，[UP-121](../references/upstream-issues.md#up-121) 以贪心顺序排除任一端已在当前词表或本轮已被占用的建议，不求全局最大匹配。
5. 每次成功预览只推进十进制 u64 周期。输出完整冻结。确认后可显式将 `proposal.pair` 作为 [findSimilarMemoryPairs](../../packages/service-memory/src/pairs.ts) 的可选同义词。保留原版诊断，不提供复刻缺陷的运行时分支。未实现词表落盘、自动审批、内置分词或另一个 `learner.rs` 投影学习器。

## 可重复证据

基线 `eb6c56e`，Rust `739081e6`。按[重放步骤](../../scripts/fixtures/README.md#phase-4-词对共现)运行 1、4 线程，两份 JSON 均逐字节一致。[31 组 67 步](../../fixtures/golden/phase-4/semantic-learning.json) 在测试里模拟显式接受全部无冲突建议，新增 24 条边。周期、跟踪数、注入数、词数及每步完整边集零偏差。`İ` 转换后达到 3 字节，`É` 只有 2 字节，`猫` 恰好 3 字节。另 [9 组原始诊断](../../fixtures/golden/phase-4/semantic-learning-issues.json) 及竞争实验不计对齐。

独立 High 审查发现共享 Unicode 小写表会读取宿主原型上的数字键。键 `97` 可绕过已知词 `apple` 的保护，键 `128049` 的 getter 也会执行。这是 TS 表结构问题。[两项回归](../../packages/service-memory/tests/semantic-learning-safety.test.ts) 先失败后通过。选择在[生成器](../../scripts/fixtures/lexical-unicode.rs)中移除表原型并冻结，不在每个调用处重复检查。保留全部 1,508 项映射和字符表。依[词表核验步骤](../../scripts/fixtures/README.md#复核分词和小写表)重跑，1,112,064 个标量和其中 161,940 个词字符的 Sigma 上下文无偏差。

`pnpm exec vp test run semantic-learning synonym pairs lexical certainty relation sdr ngram` 通过 534 项。[业务套件](../../packages/service-memory/tests/semantic-learning-safety.test.ts) 另以七种容量、3,500 次预览对照每次都全量排序的独立参考，覆盖下界更新、空表、拒绝与退化输入。`pnpm run verify` 包含回归、隔离消费和浏览器打包。

将两个学习测试的公开导入切换到 `dist/index.mjs`，在临时入口用本地断言运行 `node "$work/test.ts"`、`pnpm exec vp build "$work" --target es2023 --base ./ --outDir "$work/dist"`。本地 HTTP 服务配合 Playwright，检查控制台总数与页面异常。实测 `PASS Chromium 156.0.8078.79 and Node output identical 52`。带测试和样本的临时脚本 SHA-256 为 `c98c7413b85d8cb16bd9e1415a8be859aff690c25cca3f529614c68c3998ef60`。浏览器实跑未列入 CI。未验证语义精度、无界输入成本或持久化。

## 回滚与复查条件

停止创建学习实例即可回退。若引入自动扩词、跨域复用、持久化或事件身份，先验证误扩词、撤回、回放和权限变化。扩展容量或启用重叠率前，需量化漏选与资源开销并明确阈值定义。
