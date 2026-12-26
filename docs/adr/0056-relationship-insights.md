# ADR 0056 · 按同一授权窗口生成关系洞察

状态：采纳

## 背景与约束

TASK-5.26 接续 [ADR 0055](0055-record-health-insights.md)，实现 [insights.rs:L68-L78](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L68-L78) 的七个检测器。[record.rs:L636-L642](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L636-L642) 逐次读取时钟，散列表顺序还会影响成员和路径。标签、关系类型与不同命名空间可能混在一个存量数据集里。上游提示用于复核事实，不应当作已验证的结论。

## 候选与取舍

- 每个检测器单独获取时间和记录更接近原版调用方式，批次边界却难以复现。使用显式秒值与同一批数据，代价是宿主负责授权、可见性与快照时刻。
- 原样统计标签和原始图边会引入重复成员、悬空 ID 及普通关联产生的假共激活。采用单域、唯一成员和有类型的有效端点。没有可靠类型的旧数据可能漏报，仍可按有效连接参与枢纽计数。
- 分叉全部展开会改变结果数量，最长分支也不代表证据更强。保留每根一条路径，在已排序节点上建首个子节点索引，避免重复全图扫描。

## 决策与非目标

- [`detectRelationshipInsights(window)`](../../packages/service-memory/src/insight-relationships.ts) 接收同域 `InsightWindow`。`at` 与 `lastActivated` 均为非负、有限 Unix 秒，拒绝未来激活时间。每条 `InsightRecord` 复用 `DecayRecord`，并提供语义类型、最近激活时间与非负有限 f32 激活速度。速度在本阶段只核验。沿用 ADR 0055 的普通数据约束。宿主负责选择完整的可见记录，接口不读取时钟或写入。
- [insights.rs:L149-L247](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L149-L247) 按区分大小写的标签聚类，至少三个不同成员。Working 与 Identity 同现时报告包含该标签的所有层级，`contradiction` 且仍存活的记录另成一组。[UP-067](../references/upstream-issues.md#up-067) 排除重复和空白投票。标签提示不推断语义矛盾。
- [insights.rs:L250-L298](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L250-L298) 的过期主题要求存活且距上次激活至少 14 天，活跃主题要求累计激活至少三次且距上次不足一天，原版未要求活跃组仍存活。二者均用相同 f64 秒差除以 86,400，保留阈值是否包含端点的区别。
- [UP-068](../references/upstream-issues.md#up-068) 按记录自身 ID 解析连接，只计窗口内其他节点。[insights.rs:L328-L350](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L328-L350) 的枢纽要求至少十个不同出边目标。按 [UP-069](../references/upstream-issues.md#up-069) 与 [UP-070](../references/upstream-issues.md#up-070)，至少一个方向同时具备 `coactivation` 与 f32 权重 ≥ 0.5 才报告这对记录。取可信类型对应的最大权重，不把另一个方向的权重和本方向的类型拼在一起。显示两位小数，正中值取偶数。
- [UP-071](../references/upstream-issues.md#up-071) 只沿明确的 `causedById` 引用，从无父记录且有子节点的根开始，最多十跳。孤立环或找不到根的子图不输出路径。报告按原检测器顺序排列，集合按 UTF-8 排序，路径按实际经过的顺序保留。
- [输入索引](../../packages/service-memory/src/insight-window.ts) 的空间与记录、标签和连接总量成线性关系。除排序和输出外，按记录与连接扫描，因果链每根最多读取十次索引。暂不生成跨域洞察或执行维护。`insights.rs` 仍为 `partial/temp`。

## 可重复证据

基线 `a34747e`。固定 `739081e6` 的[重放步骤](../../scripts/fixtures/README.md#phase-4-关系洞察)使用 Rust 1.100.1 和固定时钟。1 与 4 线程原始输出一致。[40 组对照](../../packages/service-memory/tests/insight-relationships.test.ts)含 117 条记录、42 项输出。单个混合样本覆盖八种结果。另保存 11 组诊断与 1 组分叉的两条真实路径。

`pnpm exec vp test run insight decay dynamics`、`pnpm run verify`。Node 26.15 与 Chromium 156 复跑时间相邻位、0.625 与 0.875 舍入、非 BMP 排序、[输入与关系反例](../../packages/service-memory/tests/insight-relationships-safety.test.ts)和 1,200 条记录长链。未验证历史连边标记完整性、实际召回频率或主题冲突的准确率。

## 回滚与复查条件

可停止展示关系洞察，保留记录健康报告。只有核实旧关系来源后才考虑恢复未分类边的提示。若增加多路径、跨域视图或在线窗口，先验证授权范围、分支预算、时间边界及 ID 引用。
