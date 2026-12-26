# ADR 0075 · 按完整词一次性应用显式学习词表

状态：采纳

## 背景与约束

TASK-5.45 在 doc-1 的 SELECTIVE 范围内，处理 [learner.rs:L101-L227](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L101-L227) 的 `LearnedCanonicalMap` 和 [learner.rs:L404-L490](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L404-L490) 的种子、读取与投影。[memory.rs:L354-L368](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/memory.rs#L354-L368) 将学习词表作为可选第二层。与 [ADR 0074](0074-semantic-learning.md) 双向共现建议不同，这里的映射有方向、来源和置信度。两者之间没有自动采纳关系。

## 候选与取舍

- 直接复用静态 `CanonicalProjector` 会去掉部分变音符号并重组空格，丢失学习词表的阈值和精确键语义。按 Rust 原样依次替换子串又会误改词内片段并发生级联。选择保留 Rust 小写与阈值，以 [learner.rs:L294-L302](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L294-L302) 的分词规则确定边界，单次查表，保留标点和空白。
- 直接读写 `.aura.learned` 需要文件系统和二进制格式兼容，超出纯 ES2023 的算法范围。选择 [Forma 数据快照](../../packages/service-memory/spec/memory.lisp)。持久化、审批和授权变更由宿主决定。
- 遇到空键、空目标或容量不足时，部分采纳会让批次重试难以核对。选择先整批校验、暂存新增项、最后更新实例。既有合法同键继续沿用最早映射，不暗中更改置信度。

## 决策与非目标

1. [LearnedCanonicalMap](../../packages/service-memory/src/learned-map.ts) 每个授权域单独建立。显式配置和输入均校验作用域。单一 JS 运行环境内使用。`snapshot` 返回带版本 1、十进制 u64 周期、f64 时间和按 UTF-8 键排序的冻结记录。还原时校验状态、重复键和时间顺序。非种子必须有已完成周期，确认时间不得超过最后周期。拒绝非数据字段与孤立代理项。
2. 种子使用显式 Unix 秒，不允许早于当前最新有效状态。小写后相同的两端忽略。同键只留首次有效映射。新项保留 f32 的 0.8、1 次观察、`seed` 来源及相同的发现和确认时间。[UP-123](../references/upstream-issues.md#up-123) 两端须为不含 NUL 的单个非空词。[UP-125](../references/upstream-issues.md#up-125) 容量计入所有条目，可设 0 至 50,000，默认 50,000。超出整体拒绝。
3. 单词查询保留上游精确键行为，`Car` 不会命中键 `car`。阈值与置信度舍入到 f32 后按 `>=` 判断，默认 0.3。全文查询在词表为空时返回原文，存在条目时即便全部低于阈值仍会将输入转小写。它产生派生文本，不能证明两份记忆等价。
4. [UP-122](../references/upstream-issues.md#up-122) 按 Unicode 空白、ASCII 标点分隔，`car-1` 的 `car` 可投影，`carpet` 中的片段不可投影。中文全角逗号不分隔词，保守漏选优于词内误改。[UP-124](../references/upstream-issues.md#up-124) 只扫描原输入的小写形式，避免替换顺序改变输出。为限制异常放大，单次正向扩张累计超过 1,048,576 个 UTF-16 码元时抛错，不以其他词的缩短抵消。这个上限不限制原输入长度。
5. 暂不接入自动学习、词表落盘、默认召回或合并。时间窗口共现、SDR 缺口、候选归并与衰减另行验证。快照不包含阈值和容量，宿主重建须明确当前配置。授权撤回时须重建。

恢复时依 [learner.rs:L471-L480](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L471-L480)、[learner.rs:L769-L818](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L769-L818) 和 [learner.rs:L831-L840](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L831-L840) 核对证据。手动种子只能有一次观察、相同时间戳及 f32 的 0.8。非种子每轮最多确认一次。多来源记录可能带一次更早的手动种子。首轮刚产出的条目或每轮都被确认的条目，最后确认时间必须等于最后周期。该校验能阻止结构矛盾，不能证明快照来源可信。

## 可重复证据

独立 High 审查用阈值 0.9 复现了手动种子单改置信度至 1 即可生效。补充恢复测试，校验单次观察、原始时间与按来源区分的周期上界。先复现后修复，并覆盖合法的十进制 0.8、f32 0.8 及种子确认后的一轮两次观察。

基线 `7053e76`，固定上游 `739081e6`。[重放步骤](../../scripts/fixtures/README.md#phase-4-学习词表投影) 以 1、4 线程生成两份 JSON，分别逐字节一致。[35 组常规样本](../../fixtures/golden/phase-4/learned-map.json) 含 46 次调用、65 个种子对、48 条保存记录、44 条有效映射、89 次查找和 54 段投影。Rust 保存再重开，TS 在快照前后分别核对，零偏差。包含相邻 f32 阈值、空表、同键、大小写与扩展平面字符。种子机器时间只核验区间及相等关系。TS 显式时间与 u64、u32 上限另以[不变量套件](../../packages/service-memory/tests/learned-map-safety.test.ts)核验。[8 组诊断](../../fixtures/golden/phase-4/learned-map-issues.json)及两批各 64 次级联实验不计对齐。

运行 `pnpm exec vp test run learned-map canonical semantic-learning`，117 项通过。`pnpm run verify` 包含回归、隔离消费与浏览器打包。另将两个词表测试的公开导入切到 `dist/index.mjs`，以临时入口和本地断言执行 `node "$work/test.ts"`、`pnpm exec vp build "$work" --target es2023 --base ./ --outDir "$work/dist"`，本地 HTTP 与 Playwright 检查控制台和异常。实测 `PASS Chromium 156.0.8078.79 and Node output identical 55`。临时脚本含样本，SHA-256 为 `4f666ba6275b07dc671546c3e2a4f891b89a88552b95f38ce7ba4ca05fc2309d`。浏览器实跑未列入 CI。未验证自动词表质量、跨端二进制存储及极大文本。

## 回滚与复查条件

停用独立词表即可。未来若接受多词短语、自动激活批学习、放宽容量或切换分词规则，先重跑负例和快照恢复，对照误替换、查询漏选、空间放大及权限撤回。
