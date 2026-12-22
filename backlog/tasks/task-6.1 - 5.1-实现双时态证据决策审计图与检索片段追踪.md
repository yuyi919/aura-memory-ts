---
id: TASK-6.1
title: 5.1 实现双时态证据决策审计图与检索片段追踪
status: To Do
assignee: []
created_date: '2026-12-19T21:27:59Z'
labels:
  - phase-5
  - audit-graph
  - provenance
milestone: m-0
dependencies:
  - TASK-5.5
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/audit_graph.rs#L16
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/evidence.rs#L12
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/retrieval_episode.rs#L20
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
parent_task_id: TASK-6
priority: high
ordinal: 29000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
对照 audit_graph.rs:L16-L813、evidence.rs:L12-L550、applicability.rs:L19-L271、retrieval_episode.rs:L20-L804 及可选 executable_judge/research 实现基于 Record.metadata（aura.audit.v1.*）动态重建的 AuditGraph 与 explain_decision() 全链路追溯。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 AuditGraph::from_records 严格执行 recorded_at <= t && valid_from <= t < valid_until 可见性规则
- [ ] #2 同一 recorded_at 状态事件按追加索引后者胜出
- [ ] #3 explain_decision 完整返回证据来源、冲突、动作、产物、验证及 missing_links
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 补充双时态回放测试
<!-- DOD:END -->
