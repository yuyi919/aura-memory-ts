# ADR 0023 · 在隔离的单域图上提交删除和合并

状态：采纳

## 背景与约束

后续 [ADR 0029](0029-fact-preservation.md) 将合并默认改为 `safe`。本记录的原版合并语义由显式 `compat` 保留。

[会话](0020-recall-sessions.md)和[标签](0021-associative-tags.md)可以产生双向或单向边。TASK-3.21 需要验证删除和合并后的记录、派生索引、入边和因果父，以及存储失败的影响。[上游图操作](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/graph.rs#L228-L405)在写锁内调用日志。doc-1 要保留图算法，舍弃 `cognitive_store.rs` 的磁盘格式和锁实现。现有 `Storage` 没有跨记录原子写入或删除能力。

## 候选与取舍

| 选择                                   | 收益                                       | 限制与决定                                               |
| -------------------------------------- | ------------------------------------------ | -------------------------------------------------------- |
| 依次调用现有 `save` 写回               | 调用点少                                   | 已有 ID 会被拒绝，且中途失败可能只写入半批。放弃         |
| 扩展现有所有存储实现并复刻二进制日志   | 应用可以直接执行在线维护                   | 超出当前存储契约和 doc-1 范围。放弃                      |
| 显式装配单域图，向宿主一次提交一批变化 | 保留实际提交边界并可分别检查在线与重放结果 | 需要完整授权快照，宿主负责原子写入和与外部并发协调。采用 |

## 决策与非目标

1. [makeMaintenanceGraph](../../packages/service-memory/src/maintenance-graph.ts) 接收单域记录及宿主的追加函数。入口复制和校验记录、关系、权重与别名。`apply` 在构造操作时捕获命令，执行时在单实例互斥区对最新记录计算变化。拒绝混域、重复 ID、重复别名、重复边键、同一 ID 自合并和 `u32` 激活次数溢出。缺失任一合并端点直接成功，无写入。单独删除缺失 ID 仍提交删除标记并清理引用。
2. [Forma 模块](../../packages/service-memory/spec/memory.lisp)为存储轴增加内部批写入口，宿主提供 `Effect<void, StorageError>`。不修改既有 `Storage`、`Algorithm`、`LLM` 或 SQLite 表。先生成独立副本，回调成功后同步发布内存变更。失败保持全部旧状态。等待互斥许可时可以取消。提交段屏蔽外部中断，已经写入的批次不撤回。回调必须整体成功或整体失败，应自行限制执行时长，不得递归等待当前图的写操作。
3. [合并](../../packages/service-memory/src/graph-mutation.ts)保留指定幸存者的 ID、正文、来源和原有标签顺序，追加未出现的标签，级别取高，激活次数相加。强度为 `min(1, keep + 0.3 × removed)`，系数、乘法和加法分别舍入到 `f32`。转移出边时跳过幸存者自身，取较高权重，已有关系类型优先。每条边处理前检查 50 条上限，清理旧引用在转移之后。Rust 使用映射遍历次序，TS 使用传入连接次序，竞争时按相同次序复现。
4. 删除会清理所有指向该 ID 的权重、类型和因果父，不把它们改指向幸存者。单独删除只持久化删除标记，直接重放原始日志后仍可能有旧引用。合并还会将幸存者和全部受影响记录写入同一批。两条路径都清除已删除记录的 MinHash 成员、标签成员和别名。标签空桶保留，合并新增的标签不会自动加入幸存者的在线倒排。重新按当前记录建图时才重建这些桶。
5. [快照](../../packages/service-memory/README.md)可供宿主检查与重新装配召回。`nodes` 不携带授信元数据。提交批次只覆盖当前投影，宿主须保留未投影的其他字段。没有推断哪些记录可合并，没有从[近似对](0022-minhash-pair-inspection.md)自动写入，也没有替换在线运行时。`graph.rs` 的会话、自动关联、删除与合并规则共同计入文件级对齐。存储引擎、维护策略和记录模型各自另计。

## 可重复证据

- Linux x64、Rust 1.100.1、`739081e6d9c5ed3b1411f97ac27ea663be36e29f`。按[导出说明](../../scripts/fixtures/README.md)运行[真实 Rust 日志样本](../../scripts/fixtures/graph-mutations.rs)，原始双跑和额外 16 次均逐字节相同。使用 `pnpm --filter @aura-memory/service-memory run generate`、`pnpm run build:packages`、`pnpm exec vp test run packages/service-memory/tests/graph-mutations.test.ts packages/service-memory/tests/maintenance-graph.test.ts` 和 `pnpm run test:packages`。
- Node 26.15.0 和 Chromium 156 各回放 [12 组](../../packages/service-memory/tests/graph-mutations.test.ts)。原始 `0.45` 与 `0.56` 合并后为 `0.6180000305175781`。主例删除一条并更新五条，重开与内存相同。上游关闭后两种写入均返回 `Cognitive store is closed`，日志与内存不变。TS 在宿主边界模拟这一故障，比较逻辑批次与重放记录，未实现 Rust 字节格式。
- 49 条边的两种实测遍历中，先加入新边会使旧边维持 `0.25`，先访问旧边可升至 `0.75`。两次都得到 50 条边。[反例](../../packages/service-memory/tests/maintenance-graph.test.ts)另验证排队、提交中断、失败重试、快照篡改和后续召回。调用方把待删 ID 从 `b` 改为 `c` 时，延迟读取参数曾误删 `c`，现在固定删除 `b`。未验证多进程写入、具体生产持久化适配器或宿主无法判断提交结果的断线故障。

## 回滚与复查条件

停用独立维护图即可恢复原有只读工作流。已被外部存储确认的批次需通过该存储的恢复措施处理。若要接入在线删除、冲突治理、长期索引或跨实例并发，先确认授权快照、幂等、事务可见性和撤销规则。出现失效引用被召回、写失败后状态漂移或错删目标时停止写入，保留原记录、遍历次序和日志批次。
