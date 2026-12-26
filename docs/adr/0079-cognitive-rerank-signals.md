# ADR 0079 · 在候选页组合概念、因果和策略重排

状态：采纳

## 背景与约束

TASK-5.49 延续 [ADR 0078](0078-bounded-belief-rerank.md)，依 [recall_service.rs:L179-L199](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall_service.rs#L179-L199) 在信念之后逐层叠加可选信号。固定 Rust 基线有三处影响结果方向的问题，以及同一位移保护在其余三层的失败。按 [ADR 0029](0029-fact-preservation.md) 分开保留兼容结果和产品约束。

## 候选与取舍

- 分别照录四个循环会重复排序逻辑并引入同一个位移问题。提前把乘数合并后只排序一次会改变逐层舍入、覆盖率、位置和前 K 交集。
- 强因果候选可完全跳过，也可按概述与稳定模式同权。前者抹去专用分支，后者抬高未稳定证据。选择更具体的常量与强度门槛。
- 不同方向可按键顺序覆盖，或者抵消成 1。前者由无关 ID 决定风险方向，后者会丢掉稳定的避险信号。选择让稳定的 `Avoid` 优先，保留其余已定义规则。

## 决策与非目标

1. [公开预览](../../packages/service-memory/src/cognitive-rerank.ts) 在原有 `RerankEvidence` 中可独立提供 `beliefs`、`concepts`、`causal` 和 `hints`。省略时不参与。提供空集合仍有对应跳过报告。每层沿用至少 4 条、请求 K 至多 20、有覆盖才调整，按 [共同内核](../../packages/service-memory/src/limited-rerank.ts) 舍入每个 f32 操作。每层独立执行 [UP-135](../references/upstream-issues.md#up-135) 的位移限制，后一层使用上一层输出的分数与次序。
2. [信号索引](../../packages/service-memory/src/rerank-signals.ts) 按 [recall.rs:L2332-L2348](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L2332-L2348) 和 [recall.rs:L2392-L2412](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L2392-L2412) 给稳定概念 1.04，抽象分至少 0.70 的候选 1.02，变化上限 ±4%。同一层多次正向覆盖只取最大值。
3. [UP-136](../references/upstream-issues.md#up-136) 依 [recall.rs:L2581-L2588](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L2581-L2588) 和 [recall.rs:L2632-L2667](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L2632-L2667)，稳定模式结果侧 1.03、原因侧 1.01，强度至少 0.65 的候选仅结果侧 1.015。上限 ±3%。复用 `assessCausalEvidence`，按给定模式重验状态和支持，不接收失效历史。
4. [UP-137](../references/upstream-issues.md#up-137) 依 [recall.rs:L2813-L2842](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L2813-L2842) 和 [recall.rs:L2884-L2914](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L2884-L2914)，稳定 `Prefer` 或 `Recommend` 为 1.02，强度至少 0.70 的正向候选为 1.01，稳定 `Avoid` 最终取 0.99。其余无覆盖。上限 ±2%。不重复执行发现阶段的冲突抑制。
5. [UP-138](../references/upstream-issues.md#up-138) 复用证伪标记优先规则。拒绝用已证伪成员支撑概念或正向提示。直接端点之一已证伪时，该模式留作审计，跳过整条因果加分，避免给另一端错误背书。保留负向提示。纯观察与加权分开，宿主须排除仅在外部判定中证伪的正向来源。
6. 输入是同一时点宿主授权、与记录版本绑定的可信产物。检查作用域、唯一 ID 和键、成员、互斥端点、证据强度与状态、提示时间及唯一因果触发和来源下限。支持数不能高于可组成的不同配对数，时间窗和结果签名数不超过结果成员数。未提供的其他层不影响本层。仅有投影无法验证原始因果边、策略生成过程或授权。每层按成员总量建索引，另需对页排序。本轮只做预览，不修改运行时召回、存储和激活。

## 可重复证据

基线 `d596677`，Rust `739081e6`。按[重放命令](../../scripts/fixtures/README.md#phase-4-四层重排) 在 1 和 4 线程上逐字节一致。[原版常规组](../../fixtures/golden/phase-4/rerank-signals.json) 共 81 组，392 条命中、106 份报告（69 次应用、37 次跳过），包含全部 16 种开关组合。名次、逐位分数和报告字段（除耗时）零偏差。[诊断](../../fixtures/golden/phase-4/rerank-issues.json) 单列 3 组强因果候选、1 组随机方向、2 组证伪和 4 组越界，其中两条重叠降权可让第五名升至第一。保留原始数据，TS 验证方向、反序不变及每层 ±2。

`pnpm exec vp test run rerank bounded-order discovery-round` 通过 184 项。[串联](../../packages/service-memory/tests/rerank-discovery.test.ts) 用 27 组发现的 88 个时点逐层检查，四层都有实际触发。`pnpm run verify` 含声明、ESM 和浏览器构建。[信号](../../packages/service-memory/tests/rerank-signals.test.ts) 与串联共 100 项另以 `dist/index.mjs` 执行，临时入口用 `node "$work/test.ts"` 和 `pnpm exec vp build "$work" --target es2023 --base ./ --outDir "$work/dist"`，HTTP、Playwright 检查页面和控制台，实测 `PASS Chromium 156.0.8078.79 and Node output identical 100`，Node 26.15.0。含样本的脚本 SHA-256 为 `fe669cf2e9e14a05887f137fae5c5882ca0641f03aba77f31afddda5cb16bca5`。浏览器实跑未纳入 CI。合成样本不代表真实命中率，尚未验证宿主候选预算和投产效果。

## 回滚与复查条件

可独立移除任一可选字段。更改发现产物、强度门槛、冲突方向或位置约束时，同时重放常规组和诊断。接入 Algorithm 时复查时点、权限、记录版本、K 与超取预算，以及关闭全部层时的原始次序。
