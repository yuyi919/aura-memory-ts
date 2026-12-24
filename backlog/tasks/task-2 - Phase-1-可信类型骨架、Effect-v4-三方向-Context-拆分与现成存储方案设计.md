---
id: TASK-2
title: 'Phase 1: 可信类型骨架、Effect v4 三方向 Context 拆分与现成存储方案设计'
status: To Do
assignee: []
created_date: '2026-12-19T21:27:53Z'
updated_date: '2026-12-24T12:57:40Z'
labels:
  - phase-1
  - skeleton
  - effect-context
milestone: m-0
dependencies:
  - TASK-1.3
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
priority: high
ordinal: 5000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
在不实现具体算法逻辑的前提下，完成 100% 忠实于原仓库的领域类型骨架、Effect v4 三方向 Context.Service 契约（存储 / 算法提供者 / LLM 接入）、基于现成技术栈的 Storage Context Layer 选型设计，以及 Golden Fixtures 防偏移规范。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 核心领域模型类型骨架完成且均带 `// @aura-source src/<file>.rs:L<start>-L<end>` 固定锚点注释
- [ ] #2 Effect v4 三方向 Context.Service 与类型化 Error 契约清晰解耦，共享包零平台/DB 耦合
- [ ] #3 现成存储技术栈 Schema 与 InMemoryStorageLayer 契约通过门禁 TASK-2.5 确认
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 所有 Phase 1 子任务与门禁 TASK-2.5 完成且 vp check 通过
<!-- DOD:END -->
