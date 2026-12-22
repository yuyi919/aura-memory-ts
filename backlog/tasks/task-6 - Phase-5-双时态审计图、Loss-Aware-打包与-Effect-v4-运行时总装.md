---
id: TASK-6
title: 'Phase 5: 双时态审计图、Loss-Aware 打包与 Effect v4 运行时总装'
status: To Do
assignee: []
created_date: '2026-12-19T21:27:58Z'
labels:
  - phase-5
  - audit-graph
  - packing
  - effect-runtime
milestone: m-0
dependencies:
  - TASK-5.5
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
priority: high
ordinal: 28000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
完成证据与决策审计读模型、确定性有损感知上下文胶囊打包、快照分支版本控制、现成存储 Layer 落地及 AuraRuntime Effect v4 三方向 Layer 总装，最终执行全量 89 文件覆盖率与质量基线验收。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 AuditGraph、ContextCapsule（含 LossAware 压缩）与 Versioning 全部实现并通过测试
- [ ] #2 现成存储 Layer + 纯 TS 算法 Layer + 默认 LLM 回退 Layer 通过 Effect Layer 自由组合且零 Rust/WASM 依赖
- [ ] #3 通过最终里程碑审查门禁 TASK-6.4
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 所有 Phase 5 子任务与最终门禁 TASK-6.4 完成，m-0 达到可交付状态
<!-- DOD:END -->
