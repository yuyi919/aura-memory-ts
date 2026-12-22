---
id: TASK-4
title: 'Phase 3: 记忆动力学、显著性/确定性评估与二分图矛盾治理'
status: To Do
assignee: []
created_date: '2026-12-19T21:27:56Z'
labels:
  - phase-3
  - dynamics
  - belief
  - governance
milestone: m-0
dependencies:
  - TASK-3.5
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
priority: high
ordinal: 17000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
实现记忆演化动力学（激活速率 EMA、共召回强化、自适应衰减、受控晋升门禁）、零 LLM 显著性与确定性分类（含 LLM Context 回退 Layer），以及基于二分图二染色的信念矛盾消解引擎。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 激活、共召回、自适应衰减（含 Refuted 永久伤疤 1.0）与受控晋升门禁完整实现
- [ ] #2 SalienceScorer 与 RuleClaimClassifierLayer 纯规则实现且支持 Unicode 词边界
- [ ] #3 Belief 假设打分与 BFS 二分图冲突消解通过奇环/边界测试及门禁 TASK-4.4
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 所有 Phase 3 子任务与门禁 TASK-4.4 完成且测试全绿
<!-- DOD:END -->
