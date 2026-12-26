---
id: TASK-4.10
title: 对齐发布构建激活计数的 u32 回绕
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T07:31:28Z'
updated_date: '2026-12-26T07:37:04Z'
labels:
  - phase-3
  - activation
  - regression
milestone: m-0
dependencies:
  - TASK-4.7
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L35-L53
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L327-L356
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L857-L899
documentation:
  - docs/adr/0026-temporal-feedback.md
parent_task_id: TASK-4
priority: high
ordinal: 59000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-4.1 交叉审查发现 activate 在无符号计数上限后产生 4294967296。复核真实 Rust release 和公开激活所在的共享算法，保持图合并的溢出防线不变。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 真实 release 原函数覆盖有负反馈时的上溢、无负反馈时跨有符号高位和回绕后的连续激活，先前七组样本保持一致。
- [x] #2 跨界后次数、强化、时间、速度、连接更新与上游一致，不更改图合并、公开入参或调度。
- [x] #3 双端回放新旧样本，文档明确 Debug 与 release 的区别，独立确认复核结果。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
扩展现有 activation 样本，固定原始提交，使用真实 release 双跑并核对原七组，用 Rust 过界前后的补丁锁定红灯。仅修复记录激活计数，在双端回放后独立复查。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
固定原始 release 配置双跑，原七组未改。两组在修复前的共享激活函数均错误地产生 4294967296。按 u32 递增后，阻止强化时仍计数、推进速度和成对边权，跨高位后仍为正，计数上限后回到 0 并继续至 1。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
由原始 Rust release 双跑验证，新增两组上溢反例，修复共享激活函数的 u32 递增。原七组不变，独立 High 复现修复前两项偏差、复审通过。Node 与 Chromium 回放一致，完整 verify 13/13。未通过公开入口模拟数十亿次请求。
<!-- SECTION:FINAL_SUMMARY:END -->
