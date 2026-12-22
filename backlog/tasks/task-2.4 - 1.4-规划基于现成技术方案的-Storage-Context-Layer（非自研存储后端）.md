---
id: TASK-2.4
title: 1.4 规划基于现成技术方案的 Storage Context Layer（非自研存储后端）
status: To Do
assignee: []
created_date: '2026-12-19T21:27:54Z'
labels:
  - phase-1
  - storage
  - effect-context
milestone: m-0
dependencies:
  - TASK-2.2
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
parent_task_id: TASK-2
priority: high
ordinal: 9000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
落地 decision-3：拒绝复刻 aura-memory 的自定义二进制/mmap/WAL 存储（storage.rs/backend.rs/persistence.rs/cognitive_store.rs），也拒绝为性能自研存储后端。基于现有成熟 TS 生态（Node 侧 node:sqlite/better-sqlite3 + Drizzle，浏览器侧 IndexedDB/Dexie，单测侧纯内存 Map Layer）设计最小够用的表/集合映射与事务边界，仅满足 Record、双时态元数据、衍生认知状态与 Snapshot 的存取。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 明确选定目标运行环境的现成存储方案（如 SQLite/Drizzle、IndexedDB）与对应 Effect Layer 边界
- [ ] #2 完成 Record / Snapshot / CognitiveState 的最小表结构映射，零自定义二进制编解码或 WAL
- [ ] #3 提供纯内存 InMemoryStorageLayer 契约供 Phase 2-4 黄金测试与单元测试零外部依赖运行
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 输出存储选型与最小 Schema 草案，待门禁 TASK-2.5 审查
<!-- DOD:END -->
