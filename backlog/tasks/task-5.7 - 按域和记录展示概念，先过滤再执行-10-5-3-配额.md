---
id: TASK-5.7
title: 按域和记录展示概念，先过滤再执行 10 / 5 / 3 配额
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T11:16:53Z'
updated_date: '2026-12-26T11:28:28Z'
labels:
  - phase-4
  - concept
  - inspection
  - scope
milestone: m-0
dependencies:
  - TASK-5.6
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L139-L161
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L1837-L1997
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/epistemic_runtime.rs#L485-L524
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/epistemic_runtime.rs#L819-L822
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L7635-L7660
documentation:
  - docs/adr/0038-scoped-concept-surface.md
  - docs/references/upstream-issues.md
parent_task_id: TASK-5
priority: high
ordinal: 70000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
补齐 TASK-5.1 的只读概念展示。保持全局最多 10 个、单域最多 5 个、单条记录最多 3 个的限制，默认关闭，不启用召回重排。核实原版对记录先截断全局结果造成的遗漏。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 未显式启用时不展示。按原版状态、分数、置信度、簇大小、稳定优先和 UTF-8 键排序，控制全局及单域配额。
- [x] #2 记录查询要求显式域，先匹配域和记录再取最多三条。其他域或无关记录的配额不掩盖当前结果。
- [x] #3 保留候选来源与未核实标志，只读，不改变召回、信念或记录。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
使用 Rust 公开 EpistemicRuntime 和 ConceptEngine 双跑模式、精确排序、状态与展示配额。单列全局或同域拥挤下原版漏项。产品在授权候选内先匹配域和记录再截断，传递尚未核实的来源。检查隐藏输入及冲突，补 ADR 与 UP-028，双端和独立 High 复核。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
1/4 线程固定版 Rust 双跑一致，16 组兼容样本、5 组 UP-028 观察。独立 High 首审复现两个读取来源的漏洞，加三条红灯反例后逐候选固定六个列表，复审通过。Node 与 Chromium 各通过发现和展示 69 项，peer 无冲突，verify 13/13，95 文件 1668 项。扩查发现与检查的同类问题已开 TASK-5.8。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
已交付默认关闭的 surfaceConcepts，按授权域和记录匹配后执行 10 / 5 / 3 配额，保留未核实来源。UP-028 的两个遗漏单独验证。
<!-- SECTION:FINAL_SUMMARY:END -->
