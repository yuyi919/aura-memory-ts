---
id: TASK-5.40
title: 按同一时点串联四层发现、反馈与身份变化
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T19:05:06Z'
updated_date: '2026-12-26T19:17:12Z'
labels:
  - phase-4
  - maintenance
  - discovery
  - feedback
milestone: m-0
dependencies:
  - TASK-5.39
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L6452-L6523
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L244-L312
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L314-L516
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L452-L481
documentation:
  - docs/adr/0070-discovery-round.md
parent_task_id: TASK-5
priority: high
ordinal: 103000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
落实 TASK-5.3 的发现阶段。用同一域、时点、证据和显式赢家判定衔接信念、概念、因果、策略和反馈，在完整成功后才沿用新一轮状态。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 同一份有效记录完成信念、概念、因果、策略和反馈投影，明确要求当前赢家的外部判定，保留授权与单域时序约束。
- [x] #2 以真实多轮 Rust 输出核对各层报告与当前身份的保留、新增、移除和 f32 变动率，分清赢家修订率，变动率允许大于 1。
- [x] #3 历史裁决、反馈波动和纠错按身份衔接，输入、返回值篡改或中途失败不能改变前轮，旧身份或错误域不能跨轮借用判定。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
从上游归档原样引入维护发现与四层稳定性函数，运行多轮真实引擎。比较报告和 f32 边界，保留纠错、显式判定和独立的修订率及变动率。用前后轮、撤回、无效时间、错误输入及失败重试验证隔离。仅交付内存中的发现阶段。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Rust 1/4 线程 27 组 88 步四层报告加 1 组连续波动对照零偏差。UP-111 另留 3 组变化诊断。独立 High 正反顺序复核及 6f6fea9 增补回归通过。Node 26.15 与 Chromium 156 各 1,844 项，已核验 pnpm peers check、verify 13/13 和独立产物。宿主授权、分支选择与纠错持久化未实现。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
完成同域四层发现、赢家判定与纠错副本。分开报告身份增减和赢家修订。仅在证据版本和赢家均不变时承接波动。
<!-- SECTION:FINAL_SUMMARY:END -->
