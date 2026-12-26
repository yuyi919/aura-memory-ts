---
id: TASK-5.26
title: 补齐七类同域关系洞察并验证时间、连边与因果分支
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T15:32:01Z'
updated_date: '2026-12-26T15:41:47Z'
labels:
  - phase-4
  - insights
  - relationships
milestone: m-0
dependencies:
  - TASK-5.25
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L68-L78
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L149-L405
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L636-L642
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/graph.rs#L98-L132
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L5691-L5694
documentation:
  - docs/adr/0056-relationship-insights.md
parent_task_id: TASK-5
priority: high
ordinal: 89000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
在只读快照中检测标签簇、层级冲突与明确矛盾、过期与活跃主题、共激活、枢纽和因果链。不要把跨域记录、已不存在的端点或重复标签当成新的证明。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 七个关系检测器及两类冲突信号重放对齐，含激活时间相邻值、存活、强边 f32 舍入与链长边界。
- [x] #2 不混入跨域或缺失 ID，重复标签不放大支持。同权无序结果以 UTF-8 稳定输出，分支固定，循环终止。
- [x] #3 UP 观测单列，覆盖孤立单边、悬空引用、跨域、非 BMP 和反序输入等反例。无宿主时间和写操作。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
固定宿主时钟重放原始 detect_phase1，对相邻秒值与 f32 位值严格比较。分开保留重标、混域、断边、单向边与随机分支的上游观测。通过单域邻接索引、去重成员及稳定 UTF-8 顺序修正，链最多十跳。补齐反例和双端隔离。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
固定上游记录时钟，1/4 线程双跑 40 组 117 条记录、42 项输出零偏差。UP-067 至 UP-071 保留 11 组问题和一个分叉实验。修正诊断 JSON 容器键后核对内容不变。按审查建议新增 0.5 的 f32 舍入中点及前一个 f64 值。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
七种关系检测与两类冲突已只读交付。Node 和 Chromium 各 966 项，verify 13/13 共 2558 项，独立 High 终审通过。TASK-5.3 跨主题和维护仍开放。
<!-- SECTION:FINAL_SUMMARY:END -->
