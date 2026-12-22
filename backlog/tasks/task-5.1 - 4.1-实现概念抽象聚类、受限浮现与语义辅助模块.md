---
id: TASK-5.1
title: 4.1 实现概念抽象聚类、受限浮现与语义辅助模块
status: To Do
assignee: []
created_date: '2026-12-19T21:27:57Z'
labels:
  - phase-4
  - concept
  - semantic
milestone: m-0
dependencies:
  - TASK-4.4
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L67
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/concepts.rs#L24
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/temporal.rs#L20
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
parent_task_id: TASK-5
priority: medium
ordinal: 23000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
对照 concept.rs:L67-L2816 与 semantic/{mod,concepts,synonym,temporal}.rs 实现稳定信念过滤（stability>=2.0, conf>=0.55）、词项 Jaccard 聚类（max partition=80）、abstraction_score 分级及浮现上限（总 10 / 单命名空间 5）。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 未消解信念自动过滤，abstraction_score 权重（0.35/0.25/0.20/0.20）与阈值（0.75/0.50）完全一致
- [ ] #2 MAX_PARTITION_SIZE=80、MAX_SURFACED_CONCEPTS=10、MAX_SURFACED_PER_NAMESPACE=5 护栏生效
- [ ] #3 semantic/temporal.rs 相对日期解析通过 Effect ClockService 保持确定性
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 补充聚类边界与浮现配额截断单元测试
<!-- DOD:END -->
