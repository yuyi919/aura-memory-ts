# ADR 0031 · 在现有 LLM 轴显式分类陈述，隔离身份晋升

状态：采纳

## 背景与约束

TASK-4.14 承接 TASK-4.2。按 [ADR 0004](0004-forma-effect-service-isolation.md)、[ADR 0013](0013-optional-embedding-fusion.md)，记忆核心必须能离线工作，现有宿主只实现 `LLM.embed`。固定提交 `739081e6d9c5ed3b1411f97ac27ea663be36e29f` 的 [aura.rs:L6082-L6095](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L6082-L6095) 默认关闭词组规则，[aura.rs:L6196-L6206](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L6196-L6206) 先问宿主，无结果才在启用时使用规则。[certainty.rs:L239-L257](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/certainty.rs#L239-L257) 的 `asserted` 也是没有匹配时的缺省结果。引用和提问可能满足原版的身份晋升条件，见 [UP-011](../references/upstream-issues.md#up-011)。

## 候选与取舍

- 给 `LLM` 加必填方法并在 `remember` 自动调用。旧宿主都要随之修改，还会让先前仅接入向量或完全离线的普通写入暴露陈述。
- 另设公开分类服务。独立替换简单，但新增要在组合根提供的服务，与 doc-1 的单个 `LLM` 轴重复。
- **选用同一公开标识和显式工厂**。在 [Forma](../../packages/service-memory/spec/memory.lisp) 内定义结果、错误和局部调用契约。[TS 门面](../../packages/service-memory/src/claim-layer.ts) 在同一 `LLM` 上查找由工厂标记的能力，局部提供给生成的调用。保留旧的 `embed` 签名，避免误调用旧适配器上的同名方法。代价是同时提供两种能力时须使用一个工厂构造同一层。

## 决策与非目标

- 显式运行 `classifyClaim(text)` 即请求分类。`RuleClaimClassifierLayer` 与 `DefaultNoopLlmLayer` 共享离线实现，旧层也可用。`makeClaimClassifierLayer` 返回的 `Some` 优先，`None` 才回退。失败、缺陷和非法结果统一返回不含正文的 `ClassificationError`，中断保持中断。在锁定单一 Effect 4.2.1 实例的前提下，仅接收该实例的 `None` 单例或具备 `Some` 原型、自有数据字段及合法枚举的结果。仅检查 `Option.isOption` 会接受有同名标记的普通对象。进入生成函数的 `yield*` 前还需验证宿主返回的是 Effect，防止裸 `Option` 被运行时当作错误值打印正文。传入孤立代理项时在调用前拒绝。空串按上游返回 `asserted`，不用于判断写入是否合法。
- [纯规则](../../packages/service-memory/src/certainty.ts) 按 [certainty.rs:L35-L252](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/certainty.rs#L35-L252) 逐标量转小写，用固定 Unicode 18 表判定字母和数值，排除下划线并统一两种撇号。英文、乌克兰语按传闻、推测、保留、断言的顺序判别，报告动词只回看两个词。其他语言没有内置词表。[certainty.rs:L260-L307](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/certainty.rs#L260-L307) 的系数取单精度，沿用 [来源降级](../../packages/service-memory/src/guard.ts) 的强度顺序。Rust `claim_certainty` 与 `relayed_by_model` 在该边界分别投影为 `claimCertainty` 和 `relayedByModel`。不读写任意 Rust 元数据。`parseClaimCertainty` 只对 ASCII 名称折叠大小写。
- 只返回 `certainty`、`confidenceFactor` 和短语命中 `identityPhrase`。无论分类来源都不改写正文、层级、固定标记或信任。`remember`、`recall` 与胶囊流程不触发分类。原版自动晋升另作写入诊断，不进入运行时。主张 `certainty.rs` 的规则范围对齐，不扩展到 `aura.rs` 的所有写入、更新和身份块行为。

## 可重复证据

- [Rust 复现](../../scripts/fixtures/README.md#phase-3-陈述分类) 在 Linux x86-64、Rust 1.100.1 上双跑。`pnpm exec vp test run certainty` 重放 242 条分类与来源判断、16 条名称解析。Node 26.15.0 与 Chromium 156 比对通过。`maybe` 紧接 U+0558 保持一个词，U+0085 与 U+FEFF 的首尾处理不同。
- [独立业务测试](../../packages/service-memory/tests/certainty-layer.test.ts) 覆盖旧适配器、模型覆盖、无结果、非法返回、取消、翻译请求进入普通记忆后保持不变。5 条原版写入观察单列。`pnpm run verify` 包括 Forma 再生成检查与[隔离消费者](../../scripts/smoke-packages.mjs)。
- 宿主代码本身必须可信，其主动打印、伪造 Effect 实现或自行发送数据不属于此错误边界。未接入真实在线模型，未验证模型精度。语法、否定、引述和指代并无可靠消歧，分类不能用来认证身份。

## 回滚与复查条件

改回 `RuleClaimClassifierLayer` 即可移除模型调用。停止显式分类无需迁移记录。引入写入信任、身份上下文、升级 Effect 或更换 Unicode 表时重放全部对照，并对引语、否定、跨句代词和提问另做产品验收。
