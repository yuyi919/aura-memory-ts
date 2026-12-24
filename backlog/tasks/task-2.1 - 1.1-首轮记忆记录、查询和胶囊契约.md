---
id: TASK-2.1
title: 1.1 首轮记忆记录、查询和胶囊契约
status: Done
assignee:
  - '@codex'
created_date: '2026-12-19T21:27:53Z'
updated_date: '2026-12-24T13:35:24Z'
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
定义小型同域词法召回使用的 MemoryRecord、RecallQuery、Hit、Capsule 和可预期错误。对照 record.rs、lexical.rs 与 context_capsule.rs，用实际字段驱动契约。完整领域模型分配见 doc-1 与 ADR 0006。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 共享入口有可消费的类型与运行时解码，拒绝空白 id、namespace、content、query 和非法 limit 或预算。
- [x] #2 业务时间为有限 Unix 秒，[validFrom, validUntil) 支持单边缺省。拒绝相等或倒置区间、NaN、Infinity、null 与显式 undefined。
- [x] #3 在移植模块及关键规则标注 `// @aura-source`，记录选用字段、差异和未覆盖范围。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 通过严格类型检查和输入反例。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
以首轮公开行为设计 Forma 记录和 Effect Schema 输入解码，先用失败案例锁住空白、可选字段、时间、数量与预算，再用严格类型检查和公开入口用例验证。对照 record.rs 与胶囊源码记录差异。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
模型初版在时间窗口、字符串和预算上均可复现失败。显式用 Effect Schema 解码并拒绝多余字段后，pnpm exec tsc --project packages/service-memory --noEmit 与模型、源码、隔离测试 11/11 通过，vp pack 生成 ESM 及声明。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
首轮记录、查询和胶囊类型以及公开解码器已交付。支持有限业务时间与单边缺省，额外字段和越界输入失败，完整模型后续按需补齐。
<!-- SECTION:FINAL_SUMMARY:END -->
