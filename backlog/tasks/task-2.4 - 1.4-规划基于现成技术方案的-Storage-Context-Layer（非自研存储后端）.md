---
id: TASK-2.4
title: 1.4 规划基于现成技术方案的 Storage Context Layer（非自研存储后端）
status: To Do
assignee: []
created_date: '2026-12-19T21:27:54Z'
updated_date: '2026-12-24T12:57:13Z'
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
按 decision-3 设计 Node 26 内置 node:sqlite 和浏览器 IndexedDB 的宿主适配边界。定义 Record、双时态元数据、CognitiveState 与 Snapshot 的最小表或集合映射、事务边界和内存测试层。生产适配器由 TASK-6.3 落地。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 为 node:sqlite、IndexedDB 和测试用 Map 定义独立的 Storage Layer 边界，共享契约不引用宿主 API 或原生扩展
- [ ] #2 完成 Record / Snapshot / CognitiveState 的最小表结构映射，零自定义二进制编解码或 WAL
- [ ] #3 提供可运行的 Map 版 InMemoryStorageLayer，供 Phase 2–4 黄金测试与单元测试在无外部服务或数据库的环境中运行。验证真实写入读取、命名空间隔离、空结果和类型化失败路径。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 输出存储选型与最小 Schema 草案，待门禁 TASK-2.5 审查
<!-- DOD:END -->
