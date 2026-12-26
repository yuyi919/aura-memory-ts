---
id: TASK-5
title: 'Phase 4: 高阶认知浮现（概念/因果/策略/洞察）与 4 层有界重排'
status: In Progress
assignee:
  - '@codex'
created_date: '2026-12-19T21:27:57Z'
updated_date: '2026-12-26T10:59:36Z'
labels:
  - phase-4
  - cognitive
  - rerank
milestone: m-0
dependencies:
  - TASK-4.4
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
priority: high
ordinal: 22000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
实现按命名空间批处理运行的高阶认知层（归入 Algorithm Context）：概念抽象聚类、时间窗口因果挖掘、确定性策略提示模板、零 LLM 洞察与反思维护周期，并以硬限 ±2 位移的方式接入召回重排栈。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 概念、因果、策略提示与零 LLM 洞察均在纯确定性维护周期内产出只读建议
- [ ] #2 严格执行防二次方爆炸上限（5000 边 / 16 后继 / 80 分区）
- [ ] #3 4 层有界重排（±5%/±4%/±3%/±2%，单条位移 <= ±2）通过门禁 TASK-5.5
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 所有 Phase 4 子任务与门禁 TASK-5.5 完成且回归测试通过
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
按 TASK-4.4 的准入条件推进。先对照上游实际构造器做只读概念发现、浮现和时钟语义，通过独立样本及产品不变量后再做因果、策略和有界重排。每个切片独立 PR，通过四道门禁后合并。
<!-- SECTION:PLAN:END -->
