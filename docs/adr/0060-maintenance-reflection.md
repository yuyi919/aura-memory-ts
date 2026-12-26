# ADR 0060 · 在同一授权范围内生成单轮反思

状态：采纳

## 背景与约束

TASK-5.30 把 [ADR 0059](0059-scheduled-task-review.md) 的阻塞项、矛盾簇和 [ADR 0058](0058-maintenance-history.md) 的维护趋势组合为一轮反思。[aura.rs:L6592-L6604](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L6592-L6604) 取至多四个簇交给 [maintenance_service.rs:L774-L981](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L774-L981)。趋势来源是全局指标，直接复制其域标记会造成非默认项目的摘要无法接入同域历史。

## 候选与取舍

- 保留全局输入和 `default` 标签可以原样复现维护进程，却无法证明当前项目有权读取其他域的证据。[UP-083](../references/upstream-issues.md#up-083) 留存两个原始结果。
- 让调用者自行提交趋势结论和当前阶段，可能把不同批次的结果拼在一起。选择从同一份输入重算趋势，让当前阶段也取自最后一轮。代价是调用者必须在聚合前完成授权和筛选。
- 汇总全部矛盾再排序可提升覆盖面，但会改变上游先选簇后评分的顺序。保留 [epistemic_runtime.rs:L456-L469](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/epistemic_runtime.rs#L456-L469) 的有序输入和四簇边界，另报本次输入中的合格候选数。

## 决策与非目标

- [`buildMaintenanceReflection`](../../packages/service-memory/src/maintenance-reflection.ts) 接收同域任务窗口、`inspectBeliefs` 以 `limit: 4` 取得的有序矛盾簇、按写入顺序提供的同域指标。历史时间标签不排序。必须包含当前轮，最后一轮标签须与窗口 `at` 完全相同。检查域、成员标识、计数、有限值与排序。依 [epistemic_runtime.rs:L355-L369](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/epistemic_runtime.rs#L355-L369)，同批共享记录或标签必连通，拒绝拆批后仍有相同记录或可见标签的两个簇。参评簇须有记录。无法从摘要还原隐藏标签或保证各簇确实出自同批检查。
- 阻塞项沿用日历修正。簇含未解信念或冲突质量大于零才参评。波动率加上最多 1.5 的冲突质量作为分数，详情仍显示实际值。波动率至少 0.45 或质量至少 1 为高危，余下波动率至少 0.20 为中危。两组各取前二。
- 复用历史快照生成过程，保留最近 32 轮以及计算首轮更正量所需的前值。压力依次加总波动记录数、更正次数、抑制率乘十和拒绝率乘十，逐步按 f32 舍入。末轮减首轮严格越过正负 1 才变化，少于两轮标记为数据不足。恶化、平均信念变动至少 0.10 或平均抑制率至少 0.25 时生成一条趋势，分数为两个平均值之和，恶化再加 0.5。
- 全体按分数降序。并列时保持阻塞、矛盾、趋势的次序，组内维持既有顺序。最多五条，文本摘要只列前两个标题。原报告按各组截断后计数，另给 `overdueCount` 和 `contradictionCount` 表示分组截断前的候选数。数值显示遵循 Rust 的中点取偶和负零规则。任务内容可含 NUL，标题按非空 Unicode 文本贯穿反思和历史消费，记录 ID 仍拒绝 NUL。
- 只读计算，不启动后台循环、不推送提醒、不写回信念或历史。若来源是跨域汇总，不得将其作为某个项目的数据传入。

## 可重复证据

基线 `eeab219`。按[提取命令](../../scripts/fixtures/README.md#phase-4-单轮反思)在上游 `739081e6` 临时归档固定时钟，Rust 1.100.1 以 1 与 4 线程双跑输出一致。[55 组正常样本](../../packages/service-memory/tests/maintenance-reflection.test.ts)涵盖 115 轮指标、35 个簇与 60 条发现。另有 2 组作用域诊断。`pnpm exec vp test run maintenance trust inspection insight` 和 `pnpm run verify`。

在 Node 26.15 与 Chromium 156 复测对照及[独立保护用例](../../packages/service-memory/tests/maintenance-reflection-safety.test.ts)，包含跨组同分、滑窗前值、无效数值、访问器、超大整数显示和历史消费。尚未验证全局进程、原始事件的权限推导及持久化恢复。

## 回滚与复查条件

可单独停用单轮反思入口，继续读取既有历史和任务窗口。引入多域汇总、改变上游选簇策略、增加发现种类或调整限额前，复查域归属、排序和计数的含义并重跑双端对照。
