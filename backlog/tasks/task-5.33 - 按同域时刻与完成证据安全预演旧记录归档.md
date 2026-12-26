---
id: TASK-5.33
title: 按同域时刻与完成证据安全预演旧记录归档
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T17:21:14Z'
updated_date: '2026-12-26T17:32:26Z'
labels:
  - phase-4
  - maintenance
  - archival
milestone: m-0
dependencies:
  - TASK-5.32
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1164-L1260
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L25-L165
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L574-L604
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L4975-L5000
documentation:
  - docs/adr/0063-maintenance-archival.md
parent_task_id: TASK-5
priority: high
ordinal: 96000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
完成 TASK-5.3 后置维护中的年龄规则、最近保留名额与完成归档，保留当前连接清理及历史来源。以显式时钟和已经过授权的记录为输入，不运行后台或物理删除。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 按上游默认和可配置规则、最近名额、状态、时间排序、显著性与生命周期保护逐项重放原始样本。
- [x] #2 原始诊断与业务保护分开验收。无完成证据不因创建时间误删，身份与历史不丢失，同域按本轮名单清边。
- [x] #3 覆盖纳秒、时区、闰秒、极限天数、标签集合、跨域或缺字段拒绝、连续复用与产物消费。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
用上游真实 archive_old_records 及 Aura 更新路径区分完成时间、事件时间与创建时刻。保持时区、闰秒、亚秒、f32 和保留规则排序，先复现不明完成时刻和超长截止日导致的误删或中断。复用同域生命周期保护与清边，双端验证规则次序和批量边界。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Rust 1/4 线程 50 组 158 条零偏差，另有 15 组原始诊断。Aura::update 真实重现误删。512 批 24,576 条、6,886 次移除全部一致。Node 26.15 和 Chromium 156 各通过 Phase 4 的 1,434 项，verify 13/13、3,026 项。独立 High Go，另核对 976 个时间边界，复审已覆盖缺少显著性的隔离消费测试。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
完成可配置、同域且不写回的两阶段归档预演。保留永久身份与历史来源，报告缺失完成证据，拒绝日期越界。独立年龄规则仍可能单独触发，写回和调度留给后续任务。
<!-- SECTION:FINAL_SUMMARY:END -->
