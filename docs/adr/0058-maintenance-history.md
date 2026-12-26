# ADR 0058 · 维护趋势与反思摘要共用显式的周期历史

状态：采纳

## 背景与约束

TASK-5.28 为 TASK-5.3 的单次维护准备历史读取。[aura.rs:L6561-L6607](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L6561-L6607) 在同一轮记录趋势并生成反思。[aura.rs:L6642-L6676](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L6642-L6676) 的两类历史有不同的容量和读取顺序。浮点相加的次序和散列表的并列输出都会影响可见结果。

## 候选与取舍

- 在组件内部持有两条队列，调用简短，但涉及写入顺序、授权切换和重启恢复。本轮选择[纯函数](../../packages/service-memory/src/maintenance-history.ts)，宿主提供同一授权范围内按写入先后配对的数据。可重复重放，代价是每次需核验全部输入。
- 根据时间字符串重排会改变同分关系、累计差和舍入。保留输入顺序，调用者负责真实来源和先后次序。校验每对时间标签和主阶段完全相同。时间标签是不透明的字符串，不代替用于判断到期的 UTC 时刻。
- 并列时保留散列顺序会改变入选类别，见 [UP-077](../references/upstream-issues.md#up-077)。按 UTF-8 排序只用于没有既定顺序的并列项。原版对同分同名发现使用稳定排序，仍按写入先后保留。

## 决策与非目标

- `summarizeMaintenanceHistory({ namespaces, cycles, limit? })` 接受明确的非空命名空间清单，拒绝重复、越域、访问器、稀疏数组、无效文本和不一致的发现数。截断窗口之外的旧项也要校验。对[上游记录](../../packages/service-memory/spec/memory.lisp)保留独立输入和输出副本。宿主必须预先授权并隔离汇总指标、自由文本和来源 ID，函数只核对可见的结构与发现所属域。不能把全局数据交给本入口再按单一命名空间过滤。
- [maintenance_service.rs:L685-L772](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L685-L772) 的趋势保留最近 32 项，从旧到新。历史第一条以自身为前值，累计纠正数回退时增量为零。滑动窗口最早一项仍使用原始前驱。只交付孤立的一段历史会使该段首条增量归零。需从更长历史恢复完整的 32 项时，至少提供这 32 项及其前驱。
- [数值路径](../../packages/service-memory/src/maintenance-metrics.ts)按 Rust 的 f32 先转换整数分子与分母，除数为零则返回零。累计纠正事件先求整数和再转 f32。耗时使用 f64，其他浮点统计使用 f32 顺序累加。浮点迭代求和由负零开始，类别分数由正零开始。无符号计数将负零规范成正零，包括反思报告的五个字段。计数及其运算限于 JS 非负安全整数，浮点非有限或聚合溢出拒绝整次读取。
- [maintenance_service.rs:L983-L1082](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L983-L1082) 反思保留 16 项，按 [aura.rs:L6652-L6676](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L6652-L6676) 默认读取 8 项，读取请求限制在 1 到 32。两者取更小值。`recent` 从新到旧返回，`digest` 用相同窗口从旧到新计算。类别依次按高严重性数量、出现次数、平均分降序取前 12，命名空间按频数降序及名称升序取前 8。发现按分数降序、标题升序取前 6。只计入可见条目，保留每轮原有的截断元数据。
- 每轮读取实际保留的发现不超过 6 项，摘要统计最多 96 项。输入列表和域清单仍需线性读取。这里不采集时钟、推断发现、执行维护或保存状态。[aura.rs:L5081-L5091](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L5081-L5091) 删除相关记录时可独立移除整轮反思。不得将这种长度不一的历史直接按下标拼接。两个上游文件仍属 `partial/temp`。

## 可重复证据

基线 `697d10d`。按[生成说明](../../scripts/fixtures/README.md#phase-4-维护历史)从 `739081e6` 临时归档提取私有函数，Rust 1.100.1 在 1 与 4 线程输出相同。[25 组对照](../../packages/service-memory/tests/maintenance-history.test.ts)覆盖 99 轮、98 个趋势快照、77 个返回摘要及 64 条参与汇总的发现。仅将加数换序就分别得到 `3eaaaaab` 和 `3eaaaaac`。另存两组各 256 次的原始并列观测。

`pnpm exec vp test run maintenance-history insight` 和 `pnpm run verify`。Node 26.15 与 Chromium 156 同时核对[产品不变量](../../packages/service-memory/tests/maintenance-history-safety.test.ts)，含 1,100 轮、截断、累计回退、数据隔离和正负零。样本使用合成的周期与发现，未验证完整维护调度、真实日志顺序或持久化恢复。

## 回滚与复查条件

可以暂停展示历史报告，保留原始周期输入。新增持久化时明确授权分区、原始前驱和两种窗口的原子写入条件。若更改排序、分数类型或容量，先重放临界入选与数值差异。
