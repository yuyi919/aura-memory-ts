---
id: TASK-5.24
title: 让单条策略撤回跨重算生效并保留底层因果证据
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T15:04:11Z'
updated_date: '2026-12-26T15:15:37Z'
labels:
  - phase-4
  - policy
  - history
milestone: m-0
dependencies:
  - TASK-5.23
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L212-L280
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L837-L881
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L9636-L9659
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L23317-L23369
documentation:
  - docs/adr/0054-policy-retraction.md
parent_task_id: TASK-5
priority: high
ordinal: 87000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
复现上游用户撤回在相同输入重建后丢失的问题。只在单个授权历史内保留精确策略身份的撤回记录，区分责任域、因果失效和删除来源，守住只读展示。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 对当前授权报告中可精确定位的提示撤回，缺失、过时、跨域或试图重入均不得误改。撤回不会删除或失效因果证据。
- [x] #2 无边、同输入重新发现和同键替换来源均不得恢复已撤回项；冲突抑制保留原始依据。记录与信念的明确删除按最新来源清理。
- [x] #3 保留原版公开接口撤回、保存与加载真值，并单列相同输入重建后旧提示回归的真实观测。标明 TS 只保存于内存，不宣称宿主重启恢复。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
用实际记录和原版 PolicyEngine / PolicyStore 对照撤回、保存、重开、重新发现与清除来源。用产品反例锁定同键重现、重新排序、无边轮次与撤回后冲突。复用现有内存历史，验证来源删除、错误输入、连续更新与双端行为。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
固定 Rust 重放 17 组 30 步零偏差，5 次补位。5 组 UP-065 原版保存重开后为空，重新发现时相同键、ID 和 f32 分数回归。TS 同一内存历史按完整身份及行动保留撤回，宿主负责最新授权快照。复核建议已落实，5 组诊断输入文字与原始生成器一致。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
只撤回命中的提示，保留因果与冲突证据。空轮、换源、删除与防重入受测。Rust 双跑、Node 和 Chromium 各 860 项、verify 13/13 共 2452 项，独立 High 终审 Go。未实现跨进程恢复。
<!-- SECTION:FINAL_SUMMARY:END -->
