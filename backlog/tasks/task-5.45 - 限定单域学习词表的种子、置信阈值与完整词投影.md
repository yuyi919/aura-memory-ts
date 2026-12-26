---
id: TASK-5.45
title: 限定单域学习词表的种子、置信阈值与完整词投影
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T20:29:57Z'
updated_date: '2026-12-26T20:38:48Z'
labels:
  - phase-4
  - learner
  - projection
milestone: m-0
dependencies:
  - TASK-5.3
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L103-L227
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L294-L302
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L404-L490
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/memory.rs#L354-L368
documentation:
  - docs/adr/0075-learned-map-projection.md
parent_task_id: TASK-5
priority: high
ordinal: 108000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
按 doc-1 的 learner.rs SELECTIVE 范围，先交付批学习所用 LearnedCanonicalMap 的授权快照、显式种子、阈值读取和一次性查询投影。避免不受控子串替换、空词或链式改写。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 从真实 Rust 重放种子、置信度 f32 位型与筛选、读取和无歧义投影，确认同键与身份映射语义。
- [x] #2 投影只对当前域的完整词做一次替换。拒绝空键和空目标，不改变原始事实、默认检索或词典。
- [x] #3 快照、时间、u64 计数、数据源与输入都经过验证，越域、畸形或冲突输入不会污染既有状态。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
重放原始公共 API 和临时目录中的词表，核对种子默认值、f32 临界点、顺序、词形和 u64 元数据。以固定快照隔离原始记录与派生文本。对子串、空词与替换次序另列诊断。批学习的候选发现与归并单独跟进。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
35 组 46 批原始 Rust 保存和重开对照零偏差，UP-122 至 UP-125 共 8 组诊断及 2 批 64 次随机链式替换另列。独立 High 发现修改种子置信度能越过阈值，先复现再修复种子和来源周期元数据。4e1ef97b 复审 GO，独立核验 5 万条、118 项和 112 个补充检查。Node 与 Chromium 各 55 项、Phase 4 各 2113 项。pnpm peers check 和 verify 13/13、176 文件 3708 项通过。结构校验不证明授权，批学习候选另单继续。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
交付单域学习映射、显式种子、不可变快照、f32 阈值与一次性整词派生投影。不启用自动写入、检索或旧二进制存储。
<!-- SECTION:FINAL_SUMMARY:END -->
