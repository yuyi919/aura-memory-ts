---
id: TASK-4.4
title: '[审查门禁 3] 审查矛盾治理逻辑、防死循环锚定与 Unicode 边界'
status: To Do
assignee: []
created_date: '2026-12-19T21:27:57Z'
updated_date: '2026-12-24T12:57:41Z'
labels:
  - phase-3
  - review-gate
  - human-confirmation
milestone: m-0
dependencies:
  - TASK-4.3
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
parent_task_id: TASK-4
priority: high
ordinal: 21000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
阶段 3 强制审查门禁：重点审计 belief.rs 二分图奇环处理、valid_from 时间锚定、受控晋升拦截条件与 salience/certainty 的 Unicode 正则行为。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Phase 3 所有 `// @aura-source` 行号锚点核验无漂移
- [ ] #2 奇环矛盾、陈旧规则激活不抬分、Refuted 永不衰减三项关键不变量均经实测通过
- [ ] #3 用户确认放行 Phase 4 高阶认知浮现实现
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 记录审查结果与放行结论至任务 notes
<!-- DOD:END -->
