---
id: TASK-5.53
title: 按单次策略快照原子处理同轮多条撤回
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T22:51:39Z'
updated_date: '2026-12-26T22:58:03Z'
labels:
  - phase-4
  - maintenance
  - policy
  - performance
milestone: m-0
dependencies:
  - TASK-5.24
  - TASK-5.40
  - TASK-5.42
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L254-L280
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L613-L633
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L9636-L9659
documentation:
  - docs/adr/0084-atomic-policy-retractions.md
parent_task_id: TASK-5
priority: high
ordinal: 116000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-5.5 压力检查发现连续撤回时按请求重复重建同一份策略证据。保留每条来源和 UP-065 纠正语义，失效与撤回保持分离。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 同轮多条有效撤回仅取一次策略审计快照，保留来源与冲突抑制，原单项行为兼容
- [x] #2 重复、错误来源、过时、越权或重入均不能部分写入，前轮和同源分支不变
- [x] #3 原版单轮有效连续操作的终态与展示结果逐项一致，集成与压力回归入门禁
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
复现多轮多提示与重复、过时和冲突输入。用真实 Rust 连续成功撤回作为出发点，锁定终态与业务原子性。共用一次审计快照并对整批分阶段提交，保留单条语义。重放源对照与业务压力、检查双端和全仓门禁、独立 High 复核。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
旧版同轮撤回 16 项的测试先红，发现读取从 18 降至 3。固定 Rust 单线程和四线程一致，新增 265 条提示中撤回 135 条，剩余 130 条与 36 个展示位全同。另比对 512 批，204 批成功、206 批无匹配、102 批异常均符合预期。独立 High 对 a00368d2 复核 GO，独立重放 Rust，78 项、64 与 1,024 行压力通过。Node 26.15 和 Chromium 156 各 23 项，阶段累计各 2,631 项。pnpm peers check 无冲突、pnpm run verify 13/13，193 文件 4,229 项。仍未提供跨实例恢复，完整来源大小取决于实际数据。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
批量请求共用一次策略审计并暂存每个因果来源的行动表。全部匹配才提交，保留单条操作语义及既有纠正，发现轮继续先撤回再处理失效。新增 20 组 Rust 终态对照与独立错误、读取次数门禁。
<!-- SECTION:FINAL_SUMMARY:END -->
