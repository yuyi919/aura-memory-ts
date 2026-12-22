---
id: TASK-1.3
title: '[审查门禁 0] 人工确认模块边界、现成存储原则与 Effect 三方向拆分'
status: To Do
assignee: []
created_date: '2026-12-19T21:27:53Z'
updated_date: '2026-12-21T06:03:14Z'
labels:
  - phase-0
  - review-gate
  - human-confirmation
milestone: m-0
dependencies:
  - TASK-1.2
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
  - >-
    backlog/docs/research/doc-2 -
    Gemini-Research-WARM-and-Aura-Memory-Algorithms-and-TS-Architecture-Context.md
  - >-
    backlog/docs/research/doc-3 -
    GPT-Research-WARM-and-Aura-Memory-Implementation-Principles.md
parent_task_id: TASK-1
priority: high
ordinal: 4000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
阶段 0 强制确认门禁：由用户审查并批准 (1) 89 文件去留清单；(2) decision-3（采用现成存储技术栈如 SQLite/Drizzle 或 IndexedDB，不自研存储引擎）；(3) decision-4（Effect v4 三方向 Context.Service 拆分：存储 / 算法提供者 / LLM 接入）；(4) decision-1 与 decision-2。未通过前禁止进入 Phase 1。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 用户确认 31 个 DROP/Replaced 模块（安全/性能/自研二进制存储/服务端/FFI）无需移植
- [ ] #2 用户确认现成存储目标技术栈（如 node:sqlite + Drizzle / IndexedDB）与 Effect 三方向 Context 边界
- [ ] #3 decision-1 至 decision-4 已按评审结论更新状态
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 在任务 notes 记录用户签收结论后关闭本门禁
<!-- DOD:END -->
