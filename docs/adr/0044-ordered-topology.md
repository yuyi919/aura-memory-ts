# ADR 0044 · 内存拓扑保留边顺序，按节点 ID 累加权重

状态：采纳

## 背景与约束

TASK-5.14 对照 [topology.rs:L78-L113](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/topology.rs#L78-L113) 实现只持有节点和边权的图，复用 [ADR 0043](0043-neighbor-mass.md) 的 u64 节点，以精确邻居集合和边权强度提供独立查询。[topology.rs:L273-L309](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/topology.rs#L273-L309) 同时需要排序后的邻居、登记顺序下的有向边。加权分数还受[集合迭代顺序](../references/upstream-issues.md#up-038)影响。

## 候选与取舍

- [ADR 0005](0005-algorithm-library-adoption-boundaries.md) 将 Graphology 保留为宿主候选。这里不需要多重边或通用遍历。按 Rust 的向量逐行查找会随邻居数增加而变慢。使用两层 `Map` 同时保留每行登记顺序和按目标查询的能力。
- 用 f64 一次性求和会改变已经稳定的 f32 公式。按登记顺序累加仍受写入顺序影响。改为按无符号节点 ID 升序逐步做 f32 加法，只有加权交并比需要为邻居并集排序。

## 决策与非目标

- [`Topology`](../../packages/service-memory/src/topology.ts) 按 [topology.rs:L115-L237](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/topology.rs#L115-L237) 约束数值。有限 JS 参数先转为 f32，再检查 f32 有限性和范围。允许负零，强化和削弱增量非负，连接权重、保留比例与阈值在闭区间 `[0,1]`。整次操作先完成校验。拒绝自环，重复创建不覆盖，强化封顶 1，削弱保底 0。剪枝严格小于阈值，返回移除的有向边数。
- 不导入任意方向的边。所有写入保持成对对称，因而无需扫描全图清理入边。[topology.rs:L239-L338](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/topology.rs#L239-L338) 的未知节点读作空，缺边和零权重区分。源 ID 和邻居集合按数值升序，原边列表按登记顺序，均返回独立快照。
- [topology.rs:L408-L487](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/topology.rs#L408-L487) 和 [topology.rs:L549-L570](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/topology.rs#L549-L570) 的重接要求两个不同且现存的节点。舍弃两者间的边，其余邻居碰撞取较强者，权重相等保留原边，丢弃空行。两节点只有彼此一条连接时，重接后图为空。操作仅作用于显式选择的内存拓扑，不判断记录等价，不合并记忆。
- [topology.rs:L340-L406](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/topology.rs#L340-L406) 的集合交并比按 ID 精确计数，零权重边也参与。加权交并比按共同邻居的较小权重之和除以并集中较大权重之和。分母为零时返回零。设两侧邻居并集大小为 d，集合交集遍历较小行，加权计算为 `O(d log d)`。移除与重接只访问相关邻居。全图衰减访问所有有向边。
- 调用方隔离不同命名空间。本轮不接入自动强化、因果发现或记录层事务。[topology.rs:L587-L639](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/topology.rs#L587-L639) 的磁盘存储由后续宿主持久化处理。`topology.rs` 仍为 `partial/temp`。

## 可重复证据

- 按[重放步骤](../../scripts/fixtures/README.md#phase-4-内存拓扑)使用 Linux、Rust 1.100.1、固定 `739081e6`。1 与 4 线程一致。20 个公开 API 样本、116 步操作含 30 次错误，最终图和分数零偏差。另有 7 组固定升序的值逐位一致。64 个独立进程均复现原始遍历下的两种位值，观察不计入上述样本。
- `pnpm exec vp test run topology neighbor` 和 `pnpm run verify`。Node 26.15、Chromium 156 实跑[原版对照](../../packages/service-memory/tests/topology-graph.test.ts)与[业务约束](../../packages/service-memory/tests/topology-safety.test.ts)，含 64 张四节点简单图的 600 个有效重接方向、非法更新前后状态、零权重与两组 500 个不相交邻居的精确结果。未验证任意外部图、跨进程恢复或超大图吞吐。

## 回滚与复查条件

停用显式拓扑不影响当前记忆数据。接入图快照前须验证双向权重和边顺序，拒绝畸形图。改变比较顺序、自动更新或跨层决策前重放全套变更与舍入用例。
