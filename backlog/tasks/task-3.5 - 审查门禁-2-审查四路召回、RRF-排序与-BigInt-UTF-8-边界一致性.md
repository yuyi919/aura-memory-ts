---
id: TASK-3.5
title: '[审查门禁 2] 审查四路召回、RRF 排序与 BigInt/UTF-8 边界一致性'
status: To Do
assignee: []
created_date: '2026-12-19T21:27:55Z'
updated_date: '2026-12-24T12:57:41Z'
labels:
  - phase-2
  - review-gate
  - human-confirmation
milestone: m-0
dependencies:
  - TASK-3.4
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
parent_task_id: TASK-3
priority: high
ordinal: 16000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
阶段 2 强制审查门禁：审查 BM25/MinHash/SDR/RRF/Trust 源码锚点与 Golden Tests 结果，核查 64 位整数运算、整小时截断、平局 tie-break 与命名空间零串租。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Phase 2 所有模块 `// @aura-source` 行号校验通过
- [ ] #2 命名空间隔离、不可信组上限与只读 recall_as_of 行为验证通过
- [ ] #3 用户确认放行 Phase 3 动力学与矛盾治理实现
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 记录审查报告与放行结论至任务 notes
<!-- DOD:END -->
