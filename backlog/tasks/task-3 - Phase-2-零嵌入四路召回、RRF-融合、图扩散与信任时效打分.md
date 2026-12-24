---
id: TASK-3
title: 'Phase 2: 零嵌入四路召回、RRF 融合、图扩散与信任时效打分'
status: To Do
assignee: []
created_date: '2026-12-19T21:27:54Z'
updated_date: '2026-12-24T12:51:57Z'
labels:
  - phase-2
  - retrieval
  - algorithms
milestone: m-0
dependencies:
  - TASK-2.5
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
priority: high
ordinal: 11000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
以 Effect Algorithm Provider Layer 形式实现 aura-memory 确定性检索核心：BM25 词法索引、MinHash LSH UTF-8 字节 3-gram、65K-bit SDR 稀疏编码、Tag 索引、RRF 融合（k=60）、2 跳图扩散/3 跳因果遍历与信任时效加权。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 四路召回、RRF 融合、图扩散与信任时效全部作为纯 TS Algorithm Provider Layer 实现并通过 Golden Tests
- [ ] #2 严格保持命名空间隔离、整小时 age_hours 截断与确定性平局 tie-breaking
- [ ] #3 通过阶段审查门禁 TASK-3.5
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 所有 Phase 2 子任务与门禁 TASK-3.5 完成且测试全绿
<!-- DOD:END -->
