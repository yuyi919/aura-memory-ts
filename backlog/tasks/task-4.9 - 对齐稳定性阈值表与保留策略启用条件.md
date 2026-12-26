---
id: TASK-4.9
title: 对齐稳定性阈值表与保留策略启用条件
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T07:21:53Z'
updated_date: '2026-12-26T07:36:47Z'
labels:
  - phase-3
  - gates
  - retention
milestone: m-0
dependencies:
  - TASK-4.5
  - TASK-4.6
  - TASK-4.7
  - TASK-4.8
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/gates.rs#L8-L38
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/retention.rs#L7-L31
documentation:
  - docs/adr/0028-stability-and-retention.md
parent_task_id: TASK-4
priority: high
ordinal: 58000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
复核 TASK-4.1 所列 gates.rs 与 retention.rs。按原类型保留全部阈值和 RetentionPolicy 默认、启用语义，给调用方纯只读判断。上游两个文件未执行删除或评测，不扩为后台维护或计时器。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 22 个阈值的键、值、精度与 Rust 原始导出逐项一致，防止公开阈值被改写。
- [x] #2 默认策略关闭，三项按原 f64、f32、usize 语义作正值或判断，非有限与精度边界由原始样本验证，非法计数显式拒绝。
- [x] #3 无调度、删除和新增依赖。双端复测及隔离入口通过，回读父任务并复核原有动力学、反馈、衰减和受控合并证据。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
按固定提交审计额外三个常量及实际消费点。用原版 GateRegistry 和 RetentionPolicy::is_active 双跑，覆盖默认、零、符号、浮点精度、最小正值、组合和 64 位上限，计数用可无损重放的十进制文本携带。接入平台中立纯 TS 入口和隔离消费，复核 TASK-4.1 验收证据。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
对照固定提交核对全部 22 个常量，补齐 doc-1 简表未展开的三个键。45 组原版双跑，Node 和 Chromium 逐项一致。半个最小 f32 强度舍入为零，下一相邻值启用。原型自带 maxRecords 可影响初版 Schema 默认值，现改为自有值覆盖默认并直接校验，在隔离进程复测三项可写和只读原型。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
冻结 22 项阈值，按 f64 天数、f32 强度和 u64 计数判断策略，防止继承选项误启用。45 组原始样本双跑和双端重放零偏差，独立 High 另查 1536 种组合。pnpm peers check 与 verify 13/13 通过，含真实隔离消费。详见 ADR 0028。未加入定时器、清除路径或新依赖。
<!-- SECTION:FINAL_SUMMARY:END -->
