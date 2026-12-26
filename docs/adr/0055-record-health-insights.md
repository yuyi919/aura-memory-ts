# ADR 0055 · 记录健康洞察沿用实际归档保护

状态：采纳

## 背景与约束

TASK-5.25 交付 TASK-5.3 的前两个检测器。[insights.rs:L51-L65](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L51-L65) 先查衰减风险，再列晋升候选。[insights.rs:L94-L118](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L94-L118) 用强度区间提示即将归档，但 [guards.rs:L131-L144](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/guards.rs#L131-L144) 明确保留六类记录。[insights.rs:L122-L144](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L122-L144) 使用基本晋升资格，自动晋升另有条件。

## 候选与取舍

- 直接复刻强度区间会把置顶记录也报告为归档风险。只展示一次衰减后实际归档的记录又会漏掉当前强度 0.14 等风险，改变预警时间。选择先按原始区间筛选，再排除有生命周期保护的记录，见 [UP-066](../references/upstream-issues.md#up-066)。
- 把候选门槛改成自动晋升门槛会排除仍适合人工复查的记录。沿用 [ADR 0024](0024-record-dynamics.md) 的基本资格，自动晋升仍须单独检查。
- 为两个检测器缩减输入会再造一套标签、有效期与置顶契约。选择复用 [ADR 0025](0025-maintenance-decay.md) 的单域维护快照和同一保护函数，代价是也要验证图数据。

## 决策与非目标

- [`detectHealthInsights(namespace, rows)`](../../packages/service-memory/src/insights.ts) 只读已授权的 `DecayRecord` 快照。宿主负责记录可见性、级别、状态与按现行标签策略计算的 `archiveProtected`。重复 ID、跨域、缺失保护决策、显式置顶冲突和非法数值拒绝整批。输入要求同一运行环境的普通对象或无原型对象，只接受自身可枚举数据字段与稠密数组元素。根据属性描述符读取，拒绝会在解析期间改写嵌套记录的访问器。任意代理对象不在保证范围内。没有写操作、宿主时钟或外部服务调用。
- 按 [record.rs:L377-L380](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L377-L380) 与原版 f32 边界，对 `[0.05, 0.15)` 的记录检查[实际保护](../../packages/service-memory/src/decay.ts)。排除置顶、Identity、Refuted、有效期有上界、被替代或标签保护的记录。每条保留的预警都反映当前规则下持续衰减的风险。没有预测具体归档时间。
- 按 [record.rs:L433-L459](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L433-L459) 复用基本资格。激活至少 5 次，强度至少 f32 的 0.7，级别低于 Identity。`promotion_candidates` 是提示，不能代替 [record.rs:L461-L493](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L461-L493) 对冲突、波动与晋升 Identity 资历的自动检查。归档保护本身也不取消候选资格。
- 按 [insights.rs:L14-L47](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L14-L47) 输出 `Insight`，保留原始种类、阶段、严重程度、文案、ID 和字符串证据。空组不返回。记录集合按 UTF-8 排序，证据映射以按键排序的 `{ key, value }` 数组表达。检测顺序固定。关系、跨域分析和维护编排分别交付，`insights.rs` 暂为 `partial/temp`。

## 可重复证据

基线 `6bbfa4e`。按[重放步骤](../../scripts/fixtures/README.md#phase-4-记录健康洞察) 使用 Rust 1.100.1、`739081e6` 的公开 `detect_phase0`，1 与 4 线程原始输出相同。33 组 51 条输入和 22 条洞察只规范化原始无序集合。强度 0.9 的 Domain 记录在 19 和 20 次激活时均进入候选，只有后者可自动晋升。六类单例和 1 组混合误报另存，单步归档对照按 [maintenance_service.rs:L97-L119](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L97-L119) 直接调用记录衰减与实际保护谓词。

`pnpm exec vp test run insight-health decay dynamics pin-preservation` 和 `pnpm run verify`。[原版对照](../../packages/service-memory/tests/insight-health.test.ts)与[独立产品断言](../../packages/service-memory/tests/insight-health-safety.test.ts) 在 Node 26.15 和 Chromium 156 复测。覆盖相邻 f32、四级记录、最大 u32、非 BMP 顺序、重复、跨域、输入捕获与不可执行的候选。未校验宿主的标签策略来源或长期预警准确率。

## 回滚与复查条件

若展示与维护的保护规则发生分歧，暂停对外显示风险并复查输入和保护函数，保留原始观测与衰减逻辑。归档保护、晋升策略、标签体系或提示文案有变时复跑全部边界和混合对照。
