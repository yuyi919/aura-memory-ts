---
id: TASK-4.3
title: 3.3 实现信念假设打分与 BFS 二分图矛盾消解
status: To Do
assignee: []
created_date: '2026-12-19T21:27:56Z'
labels:
  - phase-3
  - belief
  - contradiction
milestone: m-0
dependencies:
  - TASK-4.1
  - TASK-4.2
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L27
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/epistemic_runtime.rs#L24
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
parent_task_id: TASK-4
priority: high
ordinal: 20000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
对照 belief.rs:L27-L3517 与 epistemic_runtime.rs:L24-L891 实现基于 valid_from ?? created_at（严禁使用 last_activated）的假设打分公式、显式 contradicts 边 BFS 二染色（仅单连通二分分量拆分，奇环/不连通保持 Unresolved）及胜出判定。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 信念时效衰减严格锚定 valid_from ?? created_at，复现防陈旧规则自增强机制
- [ ] #2 BFS 二染色正确识别奇环与多连通分量并置为 BeliefState.Unresolved
- [ ] #3 epistemic_runtime 波动率分带与矛盾簇汇总与原结构一致
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 补充二分图冲突测试集（双节点、链式、奇环三方冲突、接近平局）
<!-- DOD:END -->
