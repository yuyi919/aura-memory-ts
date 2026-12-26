---
id: TASK-5.31
title: 在自动晋升前按同域邻居刷新支持、冲突、波动与认知健康度
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T16:46:02Z'
updated_date: '2026-12-26T16:57:56Z'
labels:
  - phase-4
  - maintenance
  - epistemic
milestone: m-0
dependencies:
  - TASK-5.30
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L727-L954
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L596-L634
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L147-L156
documentation:
  - docs/adr/0061-epistemic-signals.md
parent_task_id: TASK-5
priority: high
ordinal: 94000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
完成 TASK-5.3 中衰减与晋升之间的证据刷新。固定上游原始诊断，防止同一记录自证或明确冲突被单边关系隐藏。只处理已授权单域快照，不做写回和自动晋升。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 原版正常样本逐项对照支持票、冲突票、波动率、健康度和所有阶段计数，含活动阈值与连续刷新。
- [x] #2 自证、空标签、单侧明确冲突和历史置信度变化保留真实诊断及独立安全测试。无授权跨域、输入变更或隐式状态。
- [x] #3 共享热门标签与稀疏邻接在千条以上验证。说明复杂度上限与不可恢复的历史边界。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
实跑原版更新和晋升保护，区分算法数值与输入歧义。对齐有向邻居集合、共享标签阈值、f32 变化量及对数健康度。通过显式前值表达上轮置信度，保留无前值的上游算术。用标签索引与有界工作量处理热门标签。先锁业务反例，核验原始位值、跨批次、双端、压力和隔离消费。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
739081e6 原函数 1/4 线程一致。52 普通组 59 轮、9 组批量 5280 条零偏差，另留 9 诊断。96 种子图 19642 逐轮输出另验全同。保护测试覆盖显式冲突、未观测前值、活跃窗口和过密预算。Node 26.15、Chromium 156 各跑本轮 77 项及 Phase 4 合计 1295 项。pnpm peers check 无冲突，verify 13/13，148 文件 2887 项，89 个上游文件与 803 起点通过。独立 High 对固定树 11f46d2 审查 Go，额外复核 2048/2049 分组分界与万条同组。超预算整批失败须暂停自动晋升，调用方仍需保证授权快照完整。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
同域 reviewEpistemicSignals 对齐存活邻居计票、f32 波动、健康度与报告。UP-084 至 UP-087 修正自证、空白标签、单边明确冲突被遮蔽和有前值时的置信度变化。只读，不负责自动晋升或持久化。
<!-- SECTION:FINAL_SUMMARY:END -->
