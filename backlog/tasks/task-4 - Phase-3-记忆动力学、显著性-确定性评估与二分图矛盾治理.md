---
id: TASK-4
title: 'Phase 3: 记忆动力学、显著性/确定性评估与二分图矛盾治理'
status: In Progress
assignee:
  - '@codex'
created_date: '2026-12-19T21:27:56Z'
updated_date: '2026-12-26T09:38:49Z'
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
- [x] #1 激活、共召回、自适应衰减（含 Refuted 永久伤疤 1.0）与受控晋升门禁完整实现
- [x] #2 SalienceScorer 与 RuleClaimClassifierLayer 纯规则实现且支持 Unicode 词边界
- [ ] #3 Belief 假设打分与 BFS 二分图冲突消解通过奇环/边界测试及门禁 TASK-4.4
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 所有 Phase 3 子任务与门禁 TASK-4.4 完成且测试全绿
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
依次交付单记录动力学和晋升、维护衰减与受控合并、显著性与确定性、信念与矛盾治理。按实际调用关系拆可运行小步，分别对照固定 Rust 提交、补充反例、独立 High 审查、逐轮双平台 CI，最后复核阶段门禁。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
TASK-4.1 已完成专门验收，含 TASK-4.5 至 TASK-4.10 的记录动力学、维护、反馈、合并、阈值与计数边界。下一步按 TASK-4.2 先对照显著性评分的 Unicode 与单精度边界。

TASK-4.13 和 TASK-4.14 覆盖显著性与离线规则分类。TASK-4.2 仍待经验阈值，未开始信念冲突的签收。
<!-- SECTION:NOTES:END -->
