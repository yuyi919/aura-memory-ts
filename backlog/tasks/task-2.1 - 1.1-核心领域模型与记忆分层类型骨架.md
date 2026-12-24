---
id: TASK-2.1
title: 1.1 核心领域模型与记忆分层类型骨架
status: To Do
assignee: []
created_date: '2026-12-19T21:27:53Z'
updated_date: '2026-12-24T12:57:40Z'
labels:
  - phase-1
  - skeleton
  - domain-model
milestone: m-0
dependencies:
  - TASK-1.3
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/levels.rs#L19
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L21
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/consequence.rs#L22
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
parent_task_id: TASK-2
priority: high
ordinal: 6000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
依据固定行号定义纯 TS 领域类型、Schema、枚举与常量骨架：Level (levels.rs:L19-L218)、Record & RouteStateClass (record.rs:L21-L1221)、Pulse/Flux/AuraSynapse (types.rs:L6-L65)、ConsequenceUnit (consequence.rs:L22-L339)、Outcome/OutcomeReceipt (outcome.rs:L20-L119, outcome_receipt.rs:L16-L530)、TenantConfig (tenant.rs:L22-L616)、Identity/Anchors (identity.rs:L13-L214, anchors.rs:L5-L129)。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 所有字段名、枚举值、衰减率与置信度常量与原 Rust 源码逐项对齐
- [ ] #2 左闭右开有效时间区间 [valid_from, valid_until) 与 NaN/Infinity 校验契约已定义
- [ ] #3 每个导出的类型/常量均包含 `// @aura-source` 固定行号注释
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 通过 vp check 与领域边界单元测试
<!-- DOD:END -->
