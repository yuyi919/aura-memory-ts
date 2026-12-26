# ADR 0043 · 保留 64 位拓扑节点和 512 位邻域足迹的不同语义

状态：采纳

## 背景与约束

TASK-5.13 为 TASK-5.2 提供两个独立原语。[topology.rs:L53-L76](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/topology.rs#L53-L76) 需要把完整记录 ID 映射到 u64。[neighbor_mass.rs:L47-L105](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/neighbor_mass.rs#L47-L105) 需要把若干邻居 ID 投影到 8 个 u64 字。两者共用 FNV-1a，输入编码、输出宽度与用途不同。依据 [ADR 0005](0005-algorithm-library-adoption-boundaries.md) 和[移植规范](../REWRITE_STANDARDS.md)，数值与时间边界严格复现，保持纯 ES2023。

## 候选与取舍

- 直接使用已有的 XXH3 排序键、通用布隆过滤器或 32 位 `number` 运算，会改变节点 ID、盐值布局或高位。选用一份同步的非加密 FNV-1a 循环，显式按 u64 溢出，复用 `@aura-memory/shared` 的 UTF-8 编码。
- 邻居 ID 的精确集合 Jaccard 可以证明有无交集，但不能复现 [neighbor_mass.rs:L107-L152](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/neighbor_mass.rs#L107-L152) 的得分。保留独立足迹类型和只读结果，精确邻居集合由拓扑图维护。禁止将足迹相等当成记录同一或存在因果边的依据。

## 决策与非目标

- [`nodeIdFor`](../../packages/service-memory/src/topology-id.ts) 对合法 Unicode 字符串的原始字节计算，空串也有确定输出。拒绝孤立代理项，避免编码替代字符引入歧义。调用方先划定授权域，原语不拼接命名空间。`NodeId` 使用 `bigint`，不经过 `number`。
- [`NeighborMassFootprint`](../../packages/service-memory/src/neighbor-mass.ts) 接收自有、稠密的数据数组。构造时去重并验证 u64，再把单字节盐 0、1、2 分别放在 8 字节小端 ID 之前。哈希模 512，按每字从低位到高位写入，只有新亮位增加计数。`words` 返回快照。`unionCount` 由两侧计数减交集得到，整数均可精确表示。并集非空时将交并比舍入 f32，空并集返回 0。`neighborMassRoleSimilarity` 与同名 Rust 便捷函数共用同一条计算路径。
- 这一步只提供内存计算，不写存储、不改变召回、合并或上层推理。[neighbor_mass.rs:L154-L161](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/neighbor_mass.rs#L154-L161) 的 Python 入口只委托给同一原语，本仓不提供语言绑定。`neighbor_mass.rs` 按纯算法范围完整验收，`topology.rs` 仅完成节点映射。

## 可重复证据

- 按[双跑步骤](../../scripts/fixtures/README.md#phase-4-拓扑节点-id-与邻域足迹)，Linux、Rust 1.100.1、固定 `739081e6`，1 和 4 线程输出相同。20 组节点 ID 和 40 组足迹样本逐项比较，两侧每个字、位数、交并和 f32 位值一致。
- `pnpm exec vp test run topology-id neighbor`、`pnpm run verify`。Node 26.15 和 Chromium 156 对[原始样本](../../packages/service-memory/tests/neighbor-mass.test.ts)与[独立边界](../../packages/service-memory/tests/neighbor-safety.test.ts)重放，覆盖逐位枚举、极端输入、非法值、快照隔离和零交集下的高估。
- [UP-037](../references/upstream-issues.md#up-037) 记录两组各 500 个不相交的连续 ID 得分 1。上游文件开头已说明饱和风险。未评估真实数据的节点度分布、内存峰值或检索收益。

## 回滚与复查条件

停用这些显式原语不影响既有路径。接入拓扑或更改 ID 生成、盐值和位宽前重放全部字与相似度，检查是否需要重建下游索引。需要精确交集时直接比较原始邻居集合。
