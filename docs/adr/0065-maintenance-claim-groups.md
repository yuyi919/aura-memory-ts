# ADR 0065 · 用当前正文和明确的成员身份发现信念分组

状态：采纳

## 背景与约束

TASK-5.35 衔接 [ADR 0062](0062-maintenance-lifecycle.md) 的初始维护和 [ADR 0034](0034-belief-resolution.md) 的组内消解。[aura.rs:L6451-L6478](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L6451-L6478) 在业务时点过滤证据，并用通用区 SDR 比较不同层级的文本。需要同时保持 f32 阈值与连通关系，避免编辑后延用旧向量、不同标签串组和随机编号继承错误身份。

## 候选与取舍

- 按 ID 长期缓存 SDR 最省重算，但 [UP-096](../references/upstream-issues.md#up-096) 表明正文更新会改变正确分组。暂用单次调用内按正文复用，在后续调用重新读取证据。成本是没有变更的快照仍要重新编码。
- 直接复用粗键和分量序号容易对接原始报表，但会发生 [UP-097](../references/upstream-issues.md#up-097) 和 [UP-098](../references/upstream-issues.md#up-098)。采用完整字段与有序成员列表。成员增减会生成新键，牺牲一部分跨轮连续性。后续若需继承历史，须有单独的匹配和冲突判定。
- 所有记录逐对合并位列表成本高。只比较少数代表又会漏掉非代表记录搭起的桥。采用精确代表比较加按位倒排，先连接已经证实的成员，再覆盖不同分量间的可能匹配。

## 决策与非目标

1. [`groupMaintenanceClaims`](../../packages/service-memory/src/claim-groups.ts) 接收已授权的单个域、Unix 秒 `at` 与完整 `EpistemicRecord` 列表。只考虑有效区间左闭右开、生存强度至少 f32 0.05、原始内容至少 10 个 UTF-8 字节的记录。按 [UP-067](../references/upstream-issues.md#up-067) 排除空白标签和重复票，排序后取前三个，保留原文及大小写。没有标签时跳过。只实现默认 Standard 分组，未启用可选实验模式、嵌入或跨调用缓存。
2. 同域、同语义类型和同标签组合的记录按实际正文复用 [SDR](../../packages/service-memory/src/sdr.ts) 通用区编码。按 [UP-099](../references/upstream-issues.md#up-099) 和 [belief.rs:L839-L869](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L839-L869) 执行 `f32(交集大小 / 并集大小) >= f32(0.15)`，空向量不匹配。采用单链连通，允许端点之间不直接相似。只输出至少两个成员的组，记录按 UTF-8 ID 排序，组按首成员排序。
3. [聚类](../../packages/service-memory/src/claim-clusters.ts) 对至多八个不同文本直接两两比较。更大的组先与至多八个代表精确比较，对未证实连通的分量按 [belief.rs:L954-L1056](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L954-L1056) 每 4,096 条建立一块倒排表，跨块继续累计交集。同一已知分量先全部查询、再入表，避免内部重复比较。正阈值下，不共享任何位的记录必不匹配。保留每个成员参与跨分量比较，不能只用代表。单块索引空间与位域和块内活跃位总量成正比。大量共享位却不成组时仍有二次方的最坏时间成本。后续 [ADR 0082](0082-bounded-claim-postings.md) 将大组的代表预选改为按位预连接，并限制累计工作量。
4. 键是 `[[域, 语义类型, ...前三标签], 有序成员 ID]` 的 JSON，标识候选成员集合。它不承担正文版本校验。成员 ID 不变、内容改变后仍需重算假设和分数。这里不提交信念、不复用旧反馈、不合并或删除原始记录。
5. `similarity-at` 中 `Station #1106 reports low tides` 与 `Station #1931 detected broken cables` 的相似度恰为 0.15。站点和事实不同仍可能被分到一起。保留原始阈值便于比较，不能把同组当作事实等价证据。下游硬合并仍服从 [ADR 0029](0029-fact-preservation.md)。

## 可重复证据

基线 `c6b9528`，上游 `739081e6`，Rust 1.100.1。见[重放命令](../../scripts/fixtures/README.md#phase-4-信念分组)。[50 个文本输入](../../fixtures/golden/phase-4/claim-groups.json) 共 143 条，得到 47 组 98 个成员。另有 [10 个数值输入](../../fixtures/golden/phase-4/claim-diagnostics.json)。1、4 线程输出相同，核对分组及数值。另存 10 个诊断，包含重复标签引起的误分与漏分、空白标签成组、完整存储热更新和重启。129 批 14,718 条向量的扩展检查包括一个 8,301 条的跨块用例。

运行 `pnpm exec vp test run claim-groups`、`pnpm run verify` 和[打包产物测试](../../scripts/fixtures/claim-load.mjs)。Node 26.15 与 Chromium 156 复测常规样本和保护检查。Linux 上三次独立 Node 进程对 2,048 条单一话题近似文本分组耗时 1.79–1.92 秒，两话题混合为 1.31–1.40 秒。该测试只覆盖合成分组输入，未测完整维护周期或用户数据准确率。

## 回滚与复查条件

可跳过本轮信念发现，保留原始记录并标记旧输出失效。变更阈值、引入嵌入或持续缓存前，重放成员、授权、热更新和冷启动对照。接入历史反馈时需重新核对证据版本和成员变化的继承规则。
