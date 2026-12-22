---
id: TASK-1
title: 'Phase 0: 项目脚手架初始化、工作流技能安装与源码基线冻结'
status: To Do
assignee: []
created_date: '2026-12-19T21:27:52Z'
updated_date: '2026-12-21T06:03:13Z'
labels:
  - phase-0
  - orchestration
  - bootstrap
milestone: m-0
dependencies: []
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
ordinal: 1000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
基于 yuyi919/ts-workspace-template 初始化工作区，安装 yuyi919/workflow-skills 必要技能（含 effect-ts v4），并冻结 teolex2020/aura-memory@739081e6d9c5ed3b1411f97ac27ea663be36e29f 的 89 文件去留清单、Effect 三方向边界与现成存储原则。本阶段仅做编排与基线确认。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 本地工作区已从 yuyi919/ts-workspace-template 启动并通过基础检查（vp check / vp test run）
- [ ] #2 已安装并覆盖必要 workflow-skills（含 backlog-workflow, domain-modeling, vite-plus-workflow, effect-ts, grilling, brainstorming）
- [ ] #3 89 文件分类清单与 4 份架构 ADR 通过人工审查门禁 TASK-1.3
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 所有 Phase 0 子任务与门禁 TASK-1.3 完成且 backlog doctor 0 报错
<!-- DOD:END -->
