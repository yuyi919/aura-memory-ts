---
id: TASK-4.5
title: 核验记忆级别、单条衰减预测与晋升拦截原因
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T06:32:14Z'
updated_date: '2026-12-26T06:40:12Z'
labels:
  - phase-3
  - dynamics
  - promotion
milestone: m-0
dependencies:
  - TASK-3.5
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/levels.rs#L19-L124
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L266-L279
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L364-L502
documentation:
  - docs/adr/0024-record-dynamics.md
parent_task_id: TASK-4
priority: high
ordinal: 54000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-4.1 的单记录切片。对照 Level 与 Record 公开方法，提供只读的可信快照判断。显式分离基于激活的旧版衰减、路由状态衰减与当前晋升资格，无在线写入。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 级别数值、名称、衰减率、DNA、SDR、层别、升一级与无效值行为经 Rust 对照。
- [x] #2 重要性、频次旧版与路由状态单步结果各自对齐 f32，覆盖保护、混合标签和连续多步。
- [x] #3 当前自动晋升、基础资格、认知门禁及原因顺序与 Rust 严格一致，含阈值相邻值和不合法输入拒绝。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
在固定上游归档直接运行 Level、importance、apply_decay、apply_route_state_decay 和晋升方法。锁定反例与逐步 f32，接入服务包单模块 Forma 输入及纯 TS 计算，覆盖外部消费者与不合法数据。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
固定 739081e6 的 Level 和 Record 公开方法在独立归档及主验证目录双跑，结果逐字节相同。Node 26 和 Chromium 156 各重放 7 组级别、49 组记录，衰减各 146 步，逐项一致。含 0.05、0.70、0.90、0.20 的等号与相邻 f32。另在产物上用 32768 条合成记录与 Rust 逐条比对。

独立 High 在隔离目录复核 56 组、另用 20000 个输入对照原方法体与两路五步浮点位数，无阻塞。核查后明确固定与 Identity 的例外及可枚举属性边界。pnpm peers check 和 verify 13/13、878 项通过，包含生成物、独立 ESM 消费与浏览器打包。当前判断不实施晋升或归档。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
新增 describeMemoryLevel 和 inspectMemoryDynamics。两种衰减分别计算，自动晋升区分基础资格与更严格的长期证据要求。levels.rs 对齐，record.rs 仍计部分。
<!-- SECTION:FINAL_SUMMARY:END -->
