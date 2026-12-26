# ADR 0035 · 分开统计矛盾簇总数和返回列表

状态：采纳

## 背景与约束

TASK-4.18 接续 [ADR 0034](0034-belief-resolution.md)，按 [epistemic_runtime.rs:L24-L61](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/epistemic_runtime.rs#L24-L61) 提供波动率分带、稳定性统计和矛盾簇。[epistemic_runtime.rs:L240-L469](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/epistemic_runtime.rs#L240-L469) 遍历哈希表，返回的总数受默认查询上限影响。需要在纯 ES2023 中保留单精度结果，并能追溯每个信念的键和记录。

## 候选与取舍

- 原版两两查找共享记录和标签，易于复查。TS 分别按记录 ID 和标签建立临时倒排表。首次访问一个桶时标记其中未发现的邻居，随后便可丢弃该桶。每次将新发现的邻居按信念 ID 升序入栈，保持有序参考实现的深度优先遍历顺序。每个索引成员只遍历一次，保留排序和标签展开成本。
- 直接读取返回数组长度会把 21 或 101 个簇都报告为 20。按 [UP-021](../references/upstream-issues.md#up-021) 计算所有分量后再截断列表。
- 从信念键拆出域要求写入方限制标点。依据 [UP-022](../references/upstream-issues.md#up-022) 逐条比较显式域。按 [UP-023](../references/upstream-issues.md#up-023) 让键和 ID 同步排列。无需第二套运行实现。

## 决策与非目标

- [`inspectBeliefs`](../../packages/service-memory/src/belief-inspection.ts) 接收单域授权投影。域内信念 ID、键和记录 ID 各自唯一，所有引用须有标签投影。`empty` 无记录、稳定性或冲突量，其他状态要求记录。调用方负责确定业务时点、可见性、授权和波动率，不读取库或修改胜出判定。
- 先按信念 ID 的 UTF-8 顺序汇总所有信念。单精度波动率达到 0.05 计中、达到 0.20 计高。稳定性不超过 1 计低。候选满足未决、高波动、低稳定性或冲突量大于零中的任一条件。候选间按共享记录或标签连通，健康信念不作桥梁。
- 簇内按遍历顺序逐步单精度累加。对排序后的 ID 列表和域保留上游零字节分隔及 XXH3-64。每条信念对同一标签至多计一次，优先输出被至少两条信念共享的所有标签，否则按字节序取前三个。簇按平均波动率、冲突总量、信念数降序，完全并列按分量最小信念 ID 升序。限额默认 20、最多 100，仅影响返回列表。
- 此处只完成 TASK-4.3 要求的检查能力。`epistemic_runtime.rs` 仍为 `partial/temp`。未接入策略、因果、概念、完整维护引擎或持久化。检查结果不能用作自动写入依据。

## 可重复证据

- 基线 `e2822e2`，上游 `739081e6d9c5ed3b1411f97ac27ea663be36e29f`。见[双跑和扩展扫描](../../scripts/fixtures/README.md#phase-3-信念检查)。Linux x86-64、Rust 1.100.1，1 和 4 线程下 31 组完全一致。覆盖阈值两侧、传递连接、共享标签、排序和限额，另有 6 条确定性诊断和 64 次进程顺序对照。
- 单独比较三个带符号零输入。摘要从 `+0` 累加，簇内 `sum::<f32>()` 从 `-0` 累加，固定 Rust 开发构建的 `f32::max` 在正负零平局时取后值。以该构建的实际输出验收，未假定其他编译选项或平台的零符号与它相同。
- 4,096 组扩展扫描逐项核对分组和数值。3,144 个原版键数组错位，另查 TS 配对关系，未将这些输入计作原样零偏差。
- `pnpm exec vp test run inspection resolution hypothesis upstream-issues` 和 `pnpm run verify` 复验[产品不变量](../../packages/service-memory/tests/inspection-safety.test.ts)和隔离消费。Node 26.15.0 与 Chromium 156 均运行了 31 组标准样本及 9 项产品检查。未在大规模生产数据上测量时间和峰值内存。

## 回滚与复查条件

若候选阈值、统计定义、键编码或遍历顺序改变，先复查原始样本、排序和舍入。发现跨域、错配或总数漂移时停止提供受影响的检查结果，保留底层证据与只读裁决。
