---
id: TASK-5.1
title: 4.1 实现概念抽象聚类、受限浮现与语义辅助模块
status: Done
assignee:
  - '@codex'
created_date: '2026-12-19T21:27:57Z'
updated_date: '2026-12-26T12:23:25Z'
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
  - docs/adr/0042-semantic-query.md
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
- [x] #1 未消解信念自动过滤，abstraction_score 权重（0.35/0.25/0.20/0.20）与阈值（0.75/0.50）完全一致
- [x] #2 MAX_PARTITION_SIZE=80、MAX_SURFACED_CONCEPTS=10、MAX_SURFACED_PER_NAMESPACE=5 护栏生效
- [x] #3 semantic/temporal.rs 相对日期解析通过 Effect ClockService 保持确定性
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 补充聚类边界与浮现配额截断单元测试
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先以 TASK-5.6 核验拒绝证伪、默认规范词项聚类、80 分区上限与数值分级。后续逐步复核浮现配额、跨域与同名语义辅助代码，使用 Effect 时钟固定相对日期。保留原版问题证据并独立验证正确性。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
TASK-5.6 与 TASK-5.7 交付标准发现与只读展示，已覆盖分区上限、打分、证伪来源、配额和拥挤反例。继续检查来源数组、相对日期时钟及语义辅助。

TASK-5.9 已完成相对日期和时钟验证。父任务仍保留 In Progress，等待同义扩展、上下位关系及统一查询辅助完成。

TASK-5.10 至 TASK-5.12 补齐语义同义词、概念层级与组合查询。缺陷修正见 UP-029 至 UP-036。组合查询明确选择后才使用，默认召回保留。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
完成信念概念发现、配额展示、相对日期与权重、语义词表、层级和统一查询辅助。分片验收见 TASK-5.6 至 TASK-5.12，保持现有存储、召回和 ES2023 边界。
<!-- SECTION:FINAL_SUMMARY:END -->
