---
id: TASK-4.6
title: 按维护顺序预演单域路由衰减、归档和边清理
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T06:42:57Z'
updated_date: '2026-12-26T06:53:53Z'
labels:
  - phase-3
  - dynamics
  - maintenance
milestone: m-0
dependencies:
  - TASK-4.5
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L97-L145
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L35-L81
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L377-L431
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/trust.rs#L18-L103
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L177-L183
documentation:
  - docs/adr/0025-maintenance-decay.md
parent_task_id: TASK-4
priority: high
ordinal: 55000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
承接 TASK-4.1 的维护批处理。输入由宿主授权的同域完整记录快照，精确对照 maintenance_service.rs 的独立衰减段，输出计数、归档 ID 与幸存快照。保持 guards.rs 等 DROP 模块排除，不单独落盘或提前实现 Phase 4 全管线。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 双跑复现维护期开关、路由保留率、弱记录归档、固定与身份及 Refuted 保护，覆盖历史和附加保护。
- [x] #2 先删除原权重低于 0.05 或指向本轮归档 ID 的边及同键类型，存活边再乘 0.99，等号、多轮和悬空引用与 Rust 一致。
- [x] #3 拒绝混域、重复 ID、无效权重和缺失的保护事实。返回结果与输入隔离，不写库、不改变查询或提前执行晋升。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
将固定上游的衰减代码原样放入独立临时副本，双跑验证多步强度与前置门槛、历史保留、悬空边和关闭衰减。复用现有图快照校验与纯 TS 路由保留率。提前固定保护事实的宿主责任和失败路径，复核归档与显式删除的区别，补 ADR 和消费方。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
固定 739081e6 的维护段两次实跑与 run_initial_phases 重放，11 组 18 步的同字段投影逐字节相同。Node 26 与 Chromium 156 重放共 35 条处理、15 条归档，逐字段零偏差。完整初始阶段另有 7 次支持度与波动率更新，不计入本轮。独立 ESM 和锚点核对通过，verify 13/13、893 测试。额外拒绝非法开关、错误类型保护及多余历史字段。

独立 High 复核通过。补测后恢复命名空间与写入器同时非法时的报错先后，明确关闭时强度、边权仍归一到 f32。复验 102 项聚焦测试及全量 895 项通过，pnpm peers check 清洁。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
保留独立只读的同域衰减预演与 11 组固定 Rust 真值。按本轮归档集合清理弱边及类型，不误删其他悬空边或因果父。保护策略由宿主显式输入，未接入完整维护调度或事务。
<!-- SECTION:FINAL_SUMMARY:END -->
