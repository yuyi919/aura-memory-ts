# ADR 0071 · 在安全去重与归档后生成当前提示

状态：采纳

## 背景与约束

TASK-5.41 对应 [maintenance_service.rs:L518-L619](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L518-L619) 的维护末段。上游先合并，生成两跳提示和任务提醒，再按年龄和完成情况归档。[UP-112](../references/upstream-issues.md#up-112) 表明报告会包含已失效、尚未生效或刚归档的内容。合并时还要保护 [ADR 0070](0070-discovery-round.md) 的扩展证据。

## 候选与取舍

- 照原顺序生成文本，之后按 ID 过滤。原始提醒没有 ID，先取三条再过滤也会挤走有效路径。选择先算出归档幸存者，再对当前可见记录执行提醒和两跳选择。代价是问题组的报告数字与原版不同。
- 直接把完整记录裁剪成图再合并会忽略任务身份、显式冲突、归档保护与其他证据。选择复用同一套 [`safe` 规则](0029-fact-preservation.md)、MinHash、重要性和图更新算法，额外检查完整投影。宁愿保留更多重复记录。已有图 API 仍提供显式 `compat`，自动维护不提供绕过入口。
- 分阶段真实写入需要解决半次失败与并发写入。此处提供只读预演，保留不同移除原因和完整幸存记录，供上层决定如何提交。

## 决策与非目标

1. [`previewPostDiscovery`](../../packages/service-memory/src/post-discovery.ts) 接受一个已授权域的完整快照、显式矛盾对与 RFC3339 时点。使用非负 Unix 秒，归档保留纳秒，记录有效期按 f64 计算。若闰秒或舍入使二者落在不同时钟秒，拒绝该时点。要求显式显著性、合法激活时间与有限单精度速度。记录中的计划和归档元数据必须明确给出，缺项传 `null`。
2. [合并](../../packages/service-memory/src/post-consolidation.ts) 按 ID 的 UTF-8 字节序构建候选。要求两端明确未固定、正文与图保护字段相同、无引用且当前可见。保护矛盾端点、生命周期保护项、身份标签、显著性不低于 0.7 的记录、任务标签及含任务状态或日期的记录。除激活计数与强度采用已有合并公式外，两端扩展元数据和规范化后的认知信号必须一致。宿主需先确认未投影字段及外部引用允许合并，否则禁用合并。保留原有候选检查计数。后续 [ADR 0081](0081-bounded-maintenance-pairs.md) 限制候选比较量并去掉维护路径的全对展开。
3. 合并、两跳和归档开关均默认开启，提醒独立运行。按 [ADR 0063](0063-maintenance-archival.md) 执行独立年龄与完成规则，清理实际移除目标的连接和类型。双标签记录可能被缓存年龄规则先行选中，需长期保留时显式保护。缺少完成时点仍报告 `missingCompletionIds`。合并、归档移除项分别保留，总移除列表和幸存者按 ID 排序。
4. 只对幸存且满足 [record.rs:L286-L303](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L286-L303) 的记录运行任务提醒、过期任务检查和 [两跳发现](0064-maintenance-connections.md)。有效期结束端点不包含在内。历史来源和失效记录可留在完整审计快照，不能据此当作当前提示。没有存储提交、索引写入或跨域聚合。完整维护编排和发现结果的下游使用另行验证。

5. 审查发现 TS 共用图算法会把继承属性当作显式数据。对图和变更请求只接收普通、无访问器的数据，建立索引、判定合并、选择保留者和生成变更时都只读自有字段。缺失的 `keepId` 不得由原型补齐。已校验的图记录以逐层复制自有字段的方式生成快照和写入帧，防止建图后新增的继承 setter 吞掉正文或有效期。此项是 TS 自身的修正。

## 可重复证据

基线 `cff5834`，上游 `739081e6`，Rust 1.100.1。按[复现说明](../../scripts/fixtures/README.md#phase-4-维护末段)用 1、4 线程运行原版维护末段与真实日志。对 [33 组常规样本](../../fixtures/golden/phase-4/post-discovery.json) 逐次刷新并回读，139 条输入中 7 条合并、23 条归档、109 条幸存、6 条残边清除，核对 10 条两跳计数和 16 条提醒。另有 [1 组正常时点与 5 组过期或移除对照](../../fixtures/golden/phase-4/post-discovery-issues.json)，每组各跑 8 次。

运行 `pnpm exec vp test run post-discovery maintenance-archival maintenance-schedule maintenance-connections fact-preservation consolidation` 与 `pnpm run verify`。Node 26.15、Chromium 156 核对 f32 位型、倒序输入、三开关组合、受保护字段、时间边界与溢出失败。只对比确定性投影。未核验上游写入入口、故障恢复、并发提交和自定义宿主元数据。

[合并授权](../../packages/service-memory/tests/fact-preservation.test.ts)与[末段反例](../../packages/service-memory/tests/post-discovery-safety.test.ts)覆盖了有效期和标签差异被抹平、缺失保留者、合并后凭空获得缓存标签导致零条幸存。再验证宿主 setter 无法截走写入帧字段，修改日志副本也不影响原图。6 项回归先失败后通过。Node 与 Chromium 追加复测 12 组图变更、46 组合并及 42 项事实保留和三态固定指令检查。

## 回滚与复查条件

可禁用合并、归档或两跳阶段，或退回分别调用各个只读算法。接入持久化、引入新的可合并字段或变更时钟精度前，复查完整投影、来源引用、删除授权和重启后的可见性。
