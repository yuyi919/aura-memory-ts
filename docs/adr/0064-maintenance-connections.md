# ADR 0064 · 可复查的二跳间接连接

状态：采纳

## 背景与约束

TASK-5.34 对应 [maintenance_service.rs:L557-L575](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L557-L575) 合并之后、任务提醒与归档之前的知识综合。上游按连接走两步，返回截断文案。记录表和两层邻接表遍历都会影响限额下的候选，第一支箭头还可能指向一条不存在的边。按 [ADR 0029](0029-fact-preservation.md) 分开验收可复现的原始行为与已核实的问题。

## 候选与取舍

- 扫完整张图再按文案排序会取消十个起点的预算，截断和重名还会让不同路径相互覆盖。选择按 ID 排序，在采样和每一跳之前固定顺序。低序 ID 可能长期占据窗口，轮换和按质量排序留待有实测需求时再评估。
- 强制双向边会漏掉实际可达的单向链。保留原模板时先核实它所表达的两条边。不能反向走时，第一支箭头按真实方向展示，另带三个记录 ID。
- 扫描多域输入再丢弃跨域边，与本仓授权边界不符。采用 [ADR 0062](0062-maintenance-lifecycle.md) 的单域快照。调用方决定哪些历史记录可进入窗口，算法无需另读宿主或猜测时刻。

## 决策与非目标

1. [`discoverCrossConnections`](../../packages/service-memory/src/maintenance-connections.ts) 先校验整批记录。空白域、跨域、重复 ID 或重复边整批拒绝，限额为零也校验。按 [record.rs:L378-L380](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L378-L380) 的 f32 生存门槛筛选有出边的起点。依 [UP-094](../references/upstream-issues.md#up-094) 按 UTF-8 ID 升序取前十，含只有悬空目标的起点。默认输出三条，可显式传非负安全整数。
2. 按 [background_brain.rs:L1062-L1099](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1062-L1099) 沿两条实际出边走，排除缺目标、返回起点和已有直达边的路径。仅有类型的边无效，零权重边仍存在。原版只要求起点存活，允许经过授权窗口中的失活节点。不同中间节点、相反方向和同文案路径均独立计数。每个被访问的邻接表至多排序一次，达到限额即返回。校验和索引使用与输入规模成正比的空间，额外排序成本来自起点和实际访问的出边。每个起点最多扫描一次全图的出边。
3. 按 [background_brain.rs:L1036-L1046](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1036-L1046) 对三个片段分别限制 50、30、50 个 UTF-8 字节，只截在 Unicode 标量边界。不做规范化、不加省略号。按 [UP-095](../references/upstream-issues.md#up-095) 核对第一支箭头，第二支始终沿真实出边。`sourceId`、`viaId` 和 `targetId` 始终按遍历方向排列。提示用于回看，不能证明关系类型、因果或当前有效性，也不写回图。

## 可重复证据

基线 `bb6d540`，上游 `739081e6`。按[复现命令](../../scripts/fixtures/README.md#phase-4-间接连接)运行 Rust 1.100.1 公共方法，1、4 线程输出一致。常规 42 组按文案多重集零偏差，另保留 4 组抽样和 2 组方向诊断。每组重新构造 512 次。四节点全枚举 65,536 张有向图，包含自环。对照全部 196,608 条路径，98,304 条首箭头需要修正。该数字来自图集枚举，未测真实用户图谱的误报率。

`pnpm exec vp test run maintenance-connections` 和 `pnpm run verify` 包含[方向和顺序保护](../../packages/service-memory/tests/maintenance-connections-safety.test.ts)、消费类型与边界。Node 26.15 和 Chromium 156 复测固定用例，枚举在 Node 运行。未评估跨周期多样性，不运行后台调度。

## 回滚与复查条件

可将限额设为零或跳过该阶段，不改变存储和其他维护结果。若引入轮换、多域、内容脱敏或写边功能，应重新核验授权、候选覆盖、限额和路径来源。
