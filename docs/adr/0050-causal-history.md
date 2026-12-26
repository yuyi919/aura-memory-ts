# ADR 0050 · 按域保留因果撤销，显式清理删除来源

状态：采纳

## 背景与约束

[ADR 0049](0049-causal-discovery.md) 的发现是一次性只读计算。[causal.rs:L60-L73](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L60-L73) 将人工失效定义为供审计的保留标记，[aura.rs:L9593-L9619](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L9593-L9619) 要求记录原因。若把暂时无边当成永久删除，后续建议可能重新使用已撤销的模式。明确删除记录则需要按 [aura.rs:L5042-L5062](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L5042-L5062) 清理衍生来源。

## 候选与取舍

- 只从当前报告删除目标，下一次发现会重新生成它。复用原引擎的缓存与重建路径又会遇到[零边时失效丢失](../references/upstream-issues.md#up-053)和[均值减半](../references/upstream-issues.md#up-054)。
- 保存每轮完整记录和报告有利于回溯，但会保留正文、过期分数与额外来源。把状态挂到全局对象还会引入不同域或不同使用者互相影响的风险。
- 使用调用方持有的单域内存历史，仅保存最近一轮的来源引用与人工失效项。失效项各自保留撤销时和最近匹配的两份来源。每次按当前输入重新评分。纯计算和带撤销的发现共用同一条算法路径。

## 决策与非目标

- [`CausalHistory`](../../packages/service-memory/src/causal-history.ts) 的命名空间在构造时固定。`discover` 接受和 [`discoverCausalPatterns`](0049-causal-discovery.md) 一致的参数，重新计算完整的同域证据。按 ID 索引并核对完整键，遇到 ID 碰撞拒绝本轮。只在全部检查完成后替换最近一轮的来源表。失败或重入不能留下部分更新。
- [causal.rs:L533-L552](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L533-L552) 对应 `invalidate(target, at, reason)` 与 `retract(target, at)`。目标必须提供域、完整键和 ID。域不符抛错，找不到或键不符返回 `false`。失效原因缺省为 `manual_invalidation`，撤销使用 `manual_retraction`。时间由调用方以非负有限 Unix 秒提供，允许 0 与小数。重复修正可更新原因与时间，拒绝早于上次的写入。保留首次撤销时的两侧来源 ID。
- `active()` 按完整键返回当前未失效的模式引用，包括被证据门槛拒绝的模式。`invalidations()` 单独列出失效项。两者都不能从外部改写历史。此前返回的报告是当时的快照，修正后应重新发现。单独调用无历史的纯计算函数不会读取撤销记录。
- [UP-053](../references/upstream-issues.md#up-053) 使暂时缺边只影响当轮的来源表，后续如果同一键重现仍被拦截。[UP-054](../references/upstream-issues.md#up-054) 在完成评分后过滤，重新计算报告和所有门控计数。撤销一个推断不抹去记录中的相反证据，因此 `extraction` 与其他模式的竞争数仍基于原始抽边。
- `removeRecordProvenance({ namespace, recordId, beliefIds })` 按 [causal.rs:L469-L503](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L469-L503) 清除最近一次匹配的来源命中记录或任一已删除信念的项。返回值仅列完全移除的模式 ID，按 UTF-8 升序去重。调用方须传入同域已删除记录与完整的关联信念清单，并从下次输入排除已删数据。本方法不直接操作底层记录，也不会重新打开被删除的模式。此后用相同身份重新导入数据将重新发现。
- [causal.rs:L690-L700](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L690-L700) 保留失效状态并更新匹配的支持来源。同一模式从 A 换为 B 后，删除已退出的 A 只擦除首次撤销记录中的 A 引用。无边或只出现其他模式的轮次不会清掉最近的 B。删除 B 或对应信念才移除整项。再次修改原因也不刷新支持来源。初版曾把 A 的删除等同于撤销失效，下一轮 B 错误回到稳定态，已用[原版轨迹](../../scripts/fixtures/causal-renewal.rs)修正。
- `CausalHistory` 仅适用于单个授权上下文。人工标记不按时间淘汰，内存用量随未清理标记及其来源增长。跨进程恢复、磁盘写入、级联事务、缓存失效和建议分发留待宿主接入。不保存正文或结果分数。`causal.rs` 仍为 `partial/temp`。

## 可重复证据

基线 `ae4b7d8`。按[重放步骤](../../scripts/fixtures/README.md#phase-4-因果失效)用上游 `739081e6`、Rust 1.100.1 分别以 1 和 4 线程双跑。22 组 77 步对照逐步验证变更、排序后的删除 ID、有效集合、失效原因与时间是否存在。另有 6 组同键换来源轨迹，覆盖删除前后和旧记录被删除后的重新发现。5 组原版问题观测另计。原版使用系统时钟，未声明时间戳数值与其相等。

`pnpm exec vp test run causal` 和 `pnpm run verify`。Node 26.15、Chromium 156 均运行[公开操作重放](../../packages/service-memory/tests/causal-history.test.ts)、[空窗和均值观测](../../packages/service-memory/tests/causal-gap.test.ts)和[独立不变量](../../packages/service-memory/tests/causal-history-safety.test.ts)，覆盖显式时间、旧引用、跨域、嵌套改写与重入。

## 回滚与复查条件

停用带历史的发现时应同时停用依赖撤销的建议通路。丢弃历史对象会遗失人工标记。进入持久化前复查授权隔离、删除后残留引用、恢复顺序及重试语义。
