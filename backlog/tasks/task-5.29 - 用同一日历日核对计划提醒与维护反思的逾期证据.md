---
id: TASK-5.29
title: 用同一日历日核对计划提醒与维护反思的逾期证据
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T16:17:48Z'
updated_date: '2026-12-26T16:26:57Z'
labels:
  - phase-4
  - maintenance
  - schedule
  - reflection
milestone: m-0
dependencies:
  - TASK-5.28
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L774-L839
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1101-L1162
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L8159-L8180
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L9233-L9281
documentation:
  - docs/adr/0059-scheduled-task-review.md
parent_task_id: TASK-5
priority: high
ordinal: 92000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
对照 TASK-5.3 中的任务提醒、反思阻塞项和项目时间线。核查今天到期、时区偏移、仅日期输入、完成标记与并列选入。保留原始矛盾的实跑结果，统一只读任务判定。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 提醒与阻塞项的正常场景遵循固定原版日历边界、排序、文本、f32 计分和截断，真实 Rust 样本零偏差。
- [x] #2 同日、纯日期、时区与完成矛盾保留原始对照与台账，TS 已完成任务不报警，未过期任务不标逾期。
- [x] #3 同域只读，稳定并列，完整候选数与最多两个入选项可核验，异常输入、Unicode、标签和大窗口测试通过。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
固定时钟提取三个上游路径，逐项对照日期解析、提醒顺序、文案和 f32 分数。只在已证明的高层冲突处修正。使用明确同域、显式时间和任务标签，双端验证日历端点、并列、超额、重复 ID 与恶意输入。独立 High 复审并跑全仓 verify。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
三条原版路径在固定日期对照。42 正常样本 50 条输入、32 条提醒和 23 条阻塞零偏差。UP-078 至 UP-082 另存 12 组诊断 17 种视图。日期扫描 19,695 组与提醒和时间线一致。1,200 同分压力通过。双端各 1,150 项，verify 13/13、2,742 项，独立 High Go。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
完成同域任务提醒、逾期总数与两个阻塞候选。不改任务状态，不调用通知。完整反思和维护编排仍留在 TASK-5.3。
<!-- SECTION:FINAL_SUMMARY:END -->
