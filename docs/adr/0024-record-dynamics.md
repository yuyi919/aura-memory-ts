# ADR 0024 · 从同一条记忆预测两种衰减并检查晋升资格

状态：采纳

## 背景与约束

[图维护](0023-graph-mutations.md)已经可以合并记录。维护前还要知道哪条记忆更重要、经过一次衰减后会多强、现在能否晋升。固定上游的 [Record](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L364-L503) 提供两条独立的衰减路径。旧版依赖级别和激活频次，[维护循环](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L97-L141)先保护固定记录和 Identity，其余按后果标签决定保留率。两条路径的保护条件不同。

## 候选与取舍

| 选择                                       | 收益                                       | 代价与结论                                         |
| ------------------------------------------ | ------------------------------------------ | -------------------------------------------------- |
| 只实现维护期默认公式                       | 调用简单                                   | 无法重放旧版，也无法解释同一输入的差异。放弃       |
| 在查询时衰减并自动晋升                     | 少一次宿主调用                             | 查询频率会改变维护次数，历史只读也会产生写入。放弃 |
| 先检查宿主提供的可信快照，分别预测一次衰减 | 允许对照公式、审查晋升原因，再决定何时提交 | 宿主必须提供完整的判断字段，批处理单独交付。采用   |

## 决策与非目标

1. [单模块 Forma](../../packages/service-memory/spec/memory.lisp)定义输入、结果与阻断原因。[检查入口](../../packages/service-memory/src/api.ts)严格解码，拒绝缺失字段、额外的可枚举自有字段、越界数值和不符合 Rust 字符串约束的内容。使用宿主的可信记录，普通 `remember` 仍拒绝保留标签。无时钟、I/O、持久化或在线记录修改。
2. [级别](../../packages/service-memory/src/levels.ts)从 1 到 4 依次为 Working、Decisions、Domain、Identity。Domain 及以上属于核心层并使用身份 SDR。`next` 是下一档编号，即使当前资格不足也有值，最高档为 `null`。
3. [动力学](../../packages/service-memory/src/dynamics.ts)将强度、波动率和显著性转为 `f32`，显著性钳制在 [0, 1]。重要性按强度、级别、最多 50 条连接、最多 20 次激活和显著性依次叠加。显著性是额外贡献，结果可能超过 1。各次运算按 Rust 舍入。
4. `legacyStrength` 复现 `apply_decay`。仅固定记录跳过衰减，频次最多按 10 次计，显著性最多增加 0.03，保留率上限 0.999。`routeStrength` 独立复现 `apply_route_state_decay`。精确标签优先级为驳回、支持、证据不足、其他，对应保留率 1、0.98、0.90、0.80。固定、Identity 和 Refuted 均保留原强度。`alive` 仅表示当前强度达到 0.05，无法单独决定能否归档。
5. `canPromote` 只表示非最高级、激活至少 5 次且强度至少 0.7。`epistemicBlock` 只检查下一档的限制。进入 Domain 或 Identity 时依次检查 `contradiction`、冲突数大于 0、波动率达到 0.20。进入 Identity 还要求激活至少 20 次且强度至少 0.9。`autoPromotionBlock` 先查最高级、次数和强度，再查上述限制。`canAutoPromote` 表示没有阻断。两种预测均不参与**当前**资格判断。这里没有按查询时间过滤、归档或实际升档。

## 可重复证据

基线 `00ba478`，Linux x64、Rust 1.100.1、[固定提交与重放命令](../../scripts/fixtures/README.md#phase-3-级别与记录动力学)。两次原始输出字节相同。运行 `pnpm --dir packages/service-memory run generate`、`pnpm run build:packages`、`pnpm exec vp test run packages/service-memory/tests/levels.test.ts packages/service-memory/tests/dynamics.test.ts packages/service-memory/tests/dynamics-boundary.test.ts` 及 `pnpm run test:packages`。

- Node 26.15.0 和 Chromium 156 分别通过 [7 组级别](../../packages/service-memory/tests/levels.test.ts)及 [49 组记录](../../packages/service-memory/tests/dynamics.test.ts)，两条路径各核对 146 步。无固定标记的 Identity 从强度 1 出发，三步后旧版为 `0.9702990651130676`，维护规则仍为 1。20 步 Working 样本分别为 `0.05104546621441841` 和 `0.009108085185289383`。
- 高冲突的 Working 仍可升到 Decisions。同一条件下从 Decisions 晋升被 `contradiction_record` 拦截。50 与 51 条连接的满级样本重要性均为 `1.100000023841858`。另有[输入校验与快照反例](../../packages/service-memory/tests/dynamics-boundary.test.ts)。单条判断不验证整批维护的执行顺序和持久性，`record.rs` 保持部分实现。

## 回滚与复查条件

停止调用检查入口即可，无迁移。若将结果用于自动归档或升档，先核对输入快照版本、业务有效期和批次中的操作顺序。若发现保护记录被降权、拒绝原因改变或边界数值漂移，保留原始输入、标签和轮次，停用对应写入路径。
