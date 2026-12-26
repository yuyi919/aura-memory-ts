# ADR 0028 · 只读稳定性阈值与保留策略开关

状态：采纳

## 背景与约束

TASK-4.9 补齐 TASK-4.1 的两个小模块。固定上游的 [GateRegistry](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/gates.rs#L7-L38) 存放回放验收阈值，[RetentionPolicy](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/retention.rs#L7-L31) 仅定义默认值和启用条件。胶囊另有 `CapsuleRetentionPolicy`。将这里的开关接到[维护预演](0025-maintenance-decay.md)或删除路径上会引入上游没有的行为。

## 候选与取舍

- 全部用 JS `number` 直接比较，写法短，但漏掉强度的单精度舍入，且无法无损表示所有 64 位计数。
- 为开关新增 Forma 服务需要跨编排边界携带大整数，当前计算没有存储或时钟需求。单独探测的 `BigInt` 类型也无法直接通过当前 Forma 检查。
- 采用冻结常量表和独立纯 TS 判断。调用者可直接引用阈值，在入口直接校验三项配置，沿用核心的 ES2023 边界。

## 决策与非目标

1. `GateRegistry` 保留全部 22 个上游键。13 个 `f32` 用 `Math.fround`，8 个小整数与 1 个 `f64` 直接表示。`RECALL_LATENCY_MAX_MS` 是回放参考值，未据此承诺服务时延。
2. `isRetentionActive()` 默认关闭。`maxAgeDays` 用双精度，`autoDeleteBelowStrength` 先转单精度，`maxRecords` 接受非负安全整数或 `0n` 至 `2⁶⁴−1` 的 `bigint`。三个字段缺省为零。先验证全部选项，再判断是否至少一项大于零。浮点 `NaN` 和负无穷不会单独启用，正无穷会启用。
3. 接收普通选项对象，仅复制可枚举的自有字段。试用 Effect `Struct` 时，`Object.create({ maxRecords: 1 })` 会意外启用策略。若原型上同名字段只读，构造解码输出还会报错。因此采用带自有默认值的对象展开，再直接验证字段。无效计数、额外的可枚举自有键、显式传入 `undefined` 的字段会同步报错。判断过程不访问记忆、不设定时器、不改变默认行为。调用方若要执行保留策略，仍须单独确定范围、保护规则与写入授权。

## 可重复证据

- 固定 `739081e6d9c5ed3b1411f97ac27ea663be36e29f`。按[生成命令](../../scripts/fixtures/README.md#phase-3-稳定性阈值与保留策略)在 64 位 Linux 用 Rust 1.100.1 各跑两次。`pnpm exec vp test run packages/service-memory/tests/{gates,retention}.test.ts` 检查常量、默认值和非法选项。Node 26 与 Chromium 156 重放 22 个常量和 23 组策略均严格相等。
- `2 ** -150` 天会启用策略，同值的强度舍入到零，其后一个可表示的双精度数转单精度后才启用。`2 ** 53` 作为 JS 数值计数被拒绝，`2n ** 53n` 可用。
- 临时文件 `policy.lisp` 依次写入 `(type RetentionPolicy {:maxAgeDays (Optional Float) :autoDeleteBelowStrength (Optional Float) :maxRecords (Optional BigInt)})` 和 `(export RetentionPolicy)`。`pnpm --dir packages/service-memory exec forma check "$PWD/policy.lisp"` 在 Forma 0.22.0 报 `Unknown or private type BigInt; import it explicitly.`。未验证 32 位 Rust 目标或策略执行性能。

## 回滚与复查条件

移除两个独立导出及调用即可回滚，无持久状态迁移。升级上游、改变目标字宽、跨 JSON 传递大计数，或将策略用于实际删除前，须重审数值表示、授权和样本。
