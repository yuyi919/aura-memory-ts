---
id: TASK-1.2
title: 0.2 冻结 aura-memory@739081e6 89 文件去留清单与 4 份架构 ADR
status: To Do
assignee: []
created_date: '2026-12-19T21:27:53Z'
updated_date: '2026-12-21T06:03:14Z'
labels:
  - phase-0
  - inventory
  - anchoring
milestone: m-0
dependencies:
  - TASK-1.1
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/lib.rs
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
ordinal: 3000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
核对 backlog/docs/plans/doc-1 - Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md 中的 89 文件矩阵（45 PORT / 13 SELECTIVE / 31 DROP）与固定行号锚点，核对 decision-1（TS 边界）、decision-2（锚定防偏移）、decision-3（现成存储方案替代自研后端）、decision-4（Effect v4 三方向 Context 拆分）。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 89 个 src/**/*.rs 文件覆盖率 100%，所有自定义存储/安全/性能文件显式标记为 DROP 或 Replaced
- [ ] #2 每个 PORT/SELECTIVE 文件均绑定明确目标 TS 路径与上游固定行号
- [ ] #3 decision-1 至 decision-4 草案完整无歧义
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 完成清单核对并在任务 notes 标注待人工确认选型项
<!-- DOD:END -->
