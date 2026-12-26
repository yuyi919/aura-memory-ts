# ADR 0032 · 分开计算经验置信度、文本重合度和事实判断

状态：采纳

## 背景与约束

TASK-4.15 完成 TASK-4.2 的数值部分。固定 `739081e6d9c5ed3b1411f97ac27ea663be36e29f` 的 [experience.rs:L19-L128](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/experience.rs#L19-L128) 给出来源基准、陈述基准及阈值，[experience.rs:L596-L629](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/experience.rs#L596-L629) 给出三项生成内容保护。与 [ADR 0031](0031-explicit-claim-classification.md) 的来源置信乘数用途不同。[aura.rs:L12438-L12510](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L12438-L12510) 把高重合提前转成确认。已有[事实保护约束](0029-fact-preservation.md)要求独立验证数值和行动后果。

## 候选与取舍

- 原样接通经验捕获、确认与维护。能重放完整路径，但会把时间变化和明确否定判成支持，且存在跨域预览和冻结失效。见 [UP-012](../references/upstream-issues.md#up-012) 至 [UP-015](../references/upstream-issues.md#up-015)。
- 调高确认阈值或先搜否定词。金额替换可以高度相似，词典也无法判断任意角色和时效变化。调整阈值还会破坏底层边界对照。
- **采用独立纯计算**。保留单精度数值和既有 SDR 原语，比较时只返回重合度。由有事实依据的调用方判断是否与已有证据矛盾。避免把分类结果或单个阈值升级为写入许可。

## 决策与非目标

- [Forma 契约](../../packages/service-memory/spec/memory.lisp)定义来源、输入与结果。[TS](../../packages/service-memory/src/experience.ts) 的 `describeExperienceSource` 分开返回来源类型、默认置信和元数据字符串。`inspectGeneratedClaim` 用确定性基准填充缺失置信度，给定置信度取值限 [0, 1]，显式 0 保留，生成置信上限 `0.70_f32`。合法层级 1 至 4 的投影上限为 3。[aura.rs:L12710-L12737](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L12710-L12737) 写入时实际指定 Working，本函数只重放独立保护函数。
- 已有记录或检索证据与新主张冲突时，`passesContradictionGuard` 为假，返回 `0.15_f32` 波动增量。调用者必须显式提供自有的布尔决定，不确定时不能当作已通过。这里只返回数值。[aura.rs:L12693-L12707](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L12693-L12707) 的真实写入路径丢弃该增量并跳过写入，不能推定已有记录的波动率发生变化。
- `compareExperienceClaim` 在读正文前校验域，双方使用 [sdr.rs:L217-L258](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/sdr.rs#L217-L258) 的通用区标准编码。单精度重合度在 0.5、0.65 两处向上分段，`low / moderate / high` 均无真假或身份含义。仅比较调用者提供的已授权可见文本，调用者负责时间与权限。不扫描记忆或调用存储和模型，没有确认、排队或写入副作用。
- 复核 doc-1 的 20 个具名起点及余下 29 个公开符号。此轮覆盖 [experience.rs:L19-L128](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/experience.rs#L19-L128) 和 [experience.rs:L596-L629](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/experience.rs#L596-L629) 的计算。[experience.rs:L130-L595](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/experience.rs#L130-L595) 的事件、策略与提取，[experience.rs:L631-L854](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/experience.rs#L631-L854) 的风险、队列、摘要和时钟尚未移植。`experience.rs` 保持 `partial/temp`。未修改 doc-1 的 PORT 范围。

## 可重复证据

- [固定 Rust 双跑](../../scripts/fixtures/README.md#phase-3-经验置信度与重合度)用 Linux x86-64、Rust 1.100.1。`pnpm exec vp test run experience` 覆盖 8 组保护、4 组来源、7 组标准 SDR 对照以及 10 个常量。另有 8 个由原比较条件派生的阈值边界。包含负零、最小正单精度数、阈值相邻位型。
- [业务套件](../../packages/service-memory/tests/experience-safety.test.ts)独立覆盖错域先拒绝、时间变更与否定、大小写、阈值与写权限隔离、拒绝原型继承的决定和一次性读取。Node 26.15.0 与 Chromium 156 对 38 项检查均通过。`pnpm run verify` 也验证生成物、隔离打包与类型负例。隔离 JS 进程还验证 Schema 解码后不会带入全局原型上的置信度。
- 另存 7 条预览和 4 条入队后重开诊断，不算入对齐。未验证并发队列、会话自带域或不同维护配置下的上游结果。

## 回滚与复查条件

停止调用即可回滚，不涉及迁移。将来接入维护写入时，先证明目标域和授权随队列保存、冻结在提交时仍生效、否定或关键事实改变不增强原信念。原版修正、阈值变动或 SDR 变更时重放原语和诊断，保留问题编号。
