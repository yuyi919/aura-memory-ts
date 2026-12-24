---
id: TASK-2.4
title: 1.4 实现内存写入、词法召回与有界胶囊
status: Done
assignee:
  - '@codex'
created_date: '2026-12-19T21:27:54Z'
updated_date: '2026-12-24T13:51:42Z'
labels:
  - phase-1
  - storage
  - effect-context
milestone: m-0
dependencies:
  - TASK-2.2
  - TASK-2.3
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
  - docs/adr/0006-vertical-delivery.md
  - docs/adr/0007-memory-slice-runtime.md
  - packages/service-memory/README.md
  - scripts/fixtures/README.md
parent_task_id: TASK-2
priority: high
ordinal: 9000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
集成可独立消费的 remember、recall、contextCapsule。使用 Map 测试存储，保留 node:sqlite 与 IndexedDB 的宿主选择。对比现成检索库和最小替代，记录本阶段差异。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 同 ID 可在两个命名空间独立保存。同域重复写入失败且原值不变。隔离运行时、空结果和有效时间边界有正反例。
- [x] #2 召回按同域、有效记录排序且可限量；胶囊通过实际召回生成，预算不足时为空，截断不改写原文。
- [x] #3 用固定 Rust 样本实跑对照，解释精度与排序差异。验证最小示例、无源码消费与浏览器运行。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 pnpm run verify、独立消费及 High 只读复核通过，记录限制与后续工作。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先锁住跨域、有效期、重复键、确定排序、预算和截断反例。以 Map 和 MiniSearch 的纯 TS 适配接入 Forma，验证真实 Rust 样本、独立消费、浏览器、pnpm run verify，再由独立 High 复核。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
用 pnpm run demo:memory 从 dist 写入、召回并截断。Rust 上游 739081e6 的预算 24/25/26 样本均通过。MiniSearch 的单条得分变化和两条排名反转见 ADR 0007。Chromium 156.0.8078.79 与 Node 26.15.0 的示例 JSON 相同。pnpm peers check 无问题，vp why effect 仅有 4.2.1。冻结锁文件的干净导出验证 12/12，42 项测试均通过，含无源码消费、TS 7 与浏览器构建。

High 开发与独立 High 只读审查隔离执行。审查对照 303 组预算，指出非有限时间经替换存储漏入、U+0085 空白漏拒与旧锚点文字冲突。先复现 3 项失败，修复后定向 13/13 通过，独立复核确认三项均已解决，无阻断。未验证持久化、大集合、模型真实计费或完整 BM25。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
独立 service-memory 提供真实的同域写入、业务时间召回与有界胶囊。保留已知顺序变化和替换方式。仅支持进程内数据，未改变 Todo，也未完成后续阶段。
<!-- SECTION:FINAL_SUMMARY:END -->
