---
id: TASK-6.3
title: 5.3 实现快照版本控制、现成存储 Layer 落地与 AuraRuntime Effect 总装
status: To Do
assignee: []
created_date: '2026-12-19T21:27:59Z'
updated_date: '2026-12-24T12:51:57Z'
labels:
  - phase-5
  - versioning
  - storage
  - effect-runtime
milestone: m-0
dependencies:
  - TASK-6.1
  - TASK-6.2
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/versioning.rs#L24
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura_state.rs#L18
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L114
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
parent_task_id: TASK-6
priority: high
ordinal: 31000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
对照 versioning.rs:L24-L813、aura_state.rs:L18-L173、aura.rs（精选核心业务方法）与 lib.rs，落地按 TASK-2.4 设计的现成存储 Layer（node:sqlite、IndexedDB），复用 InMemoryStorageLayer，在 apps/server 组合 Storage / Algorithm / LLM 三个 Effect Layer 并暴露 ManagedRuntime / Promise 友好的 AuraRuntime 宿主入口。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Snapshot / Branch / VersionDiff (Added/Modified/Deleted) 基于 Storage Context 完整可用
- [ ] #2 支持仅替换单个 Layer 即整体切换 Storage、Algorithm 或 LLM 实现，且保留后续细分组合的演进空间
- [ ] #3 重启（close & reopen 现成存储后端）后 Top-5 召回与激活/共激活状态完全保持，且浏览器产物不携带服务端存储实现
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 通过端到端持久化往返测试、ManagedRuntime 资源释放测试与包导出漂移检查
<!-- DOD:END -->
