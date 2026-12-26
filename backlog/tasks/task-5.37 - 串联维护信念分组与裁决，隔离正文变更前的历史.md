---
id: TASK-5.37
title: 串联维护信念分组与裁决，隔离正文变更前的历史
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T18:18:44Z'
updated_date: '2026-12-26T18:31:28Z'
labels:
  - phase-4
  - maintenance
  - belief
  - history
milestone: m-0
dependencies:
  - TASK-5.35
  - TASK-5.36
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L233-L251
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L394-L524
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1528-L1640
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1641-L1817
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L351-L364
documentation:
  - docs/adr/0067-belief-round.md
parent_task_id: TASK-5
priority: high
ordinal: 100000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
接续 TASK-5.3 的发现阶段，提供一轮确定性信念裁决及历史差异，避免把原判定和稳定次数交给被替换的事实。采用同域完整证据、显式冲突端点和业务时点。不改原始事实，不推断外部判定。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 按完整同域证据与业务时点复用当前分组、明确矛盾端点、评分及二染色，逐项核对分组、分数与维护报告。
- [x] #2 跟踪连续胜者、前后出现与移除，拒绝乱序和跨域。正文反转不得继承旧判定身份和连续次数，保留原版诊断与修正。
- [x] #3 只读结果能作为后续因果发现输入，独立验证编辑、冲突、空窗、相同时间、非活跃及失效证据，不引入宿主持久化。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
用固定时钟的真实 BeliefEngine 重放多轮证据，另在原版验证改写后的错误继承。复用 Standard 分组和单组纯 TS 裁决，以可比对的版本隔开事实变更；对照报告、胜出与稳定性，验证历史不可伪造和双端一致。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
固定时钟 Rust 41 组 106 步共 93 个信念和 171 个假设，原版时钟 1 组对照及 5 组诊断。穷举 4096 种四节点冲突图转换，905 次修订、55 次连续胜出全等。修正共享分组遗漏 namespace 及 JSON 可选有效终点守卫。High 复核后补齐终点变更永久用例并获 a5b00b2 复审 Go。Node 26、Chromium 156 本轮各 55、Phase 4 各 1705 项，peers 无冲突、verify 13/13，160 文件 3297 项。仍需由宿主保留旧证伪和保证前轮真实性，未持久化。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
提供同域不可变 BeliefRound 和维护报告。复用当前分组与显式矛盾边裁决，正文和来源版本隔离，拒绝静默延续旧确认身份。
<!-- SECTION:FINAL_SUMMARY:END -->
