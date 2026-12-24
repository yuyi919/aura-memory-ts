---
id: TASK-2
title: 'Phase 1: 记忆写入、词法召回与上下文胶囊的首个可用闭环'
status: Done
assignee:
  - '@codex'
created_date: '2026-12-19T21:27:53Z'
updated_date: '2026-12-24T16:41:50Z'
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
  - docs/adr/0006-vertical-delivery.md
  - docs/adr/0007-memory-slice-runtime.md
  - packages/service-memory/README.md
priority: high
ordinal: 5000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
按用户批准的垂直交付方案和 ADR 0006，以小型合成数据跑通真实写入、同域召回和有界胶囊。保留三轴边界，契约按需求扩展。doc-1 记录后续模块归属，既有完整算法验收项保持开放。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 首轮只在实际移植模块、关键规则与库替代点核验固定 Rust 来源。把真实夹具、隔离和预算反例接入 verify。
- [x] #2 在同一可消费入口用合成数据跑通 remember → recall → contextCapsule，覆盖写入失败、空结果、命名空间隔离和预算不足。
- [x] #3 记录候选、实测差异和替换条件。经独立复核与 TASK-2.5 用户签收后再进入后续阶段。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 所有 Phase 1 子任务与门禁 TASK-2.5 完成且 vp check 通过
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
按用户确认的垂直交付与技术决策授权执行。先记录 ADR 0006 与原范围的承接，按本轮需要绑定输入、服务、边界检查和 Rust 样本。以隔离场景先复现越界，再实现单包的真实记忆写入、同域词法召回和有界胶囊。使用固定工具链，验证干净安装、独立消费、浏览器、全量检查与 High 独立审查。保留用户对交付与主分支合并的审批。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
首轮按 ADR 0006 和 ADR 0007 执行，TASK-2.1 到 TASK-2.4 已交付。独立审查通过。TASK-2.5 仍等待用户签收本轮交付和下一轮范围。

所有首轮子任务已完成，用户已通过 TASK-2.5 并批准合并 PR #1，进入下一轮。范围延续 ADR 0006 的首个可用闭环，保留后续完整能力的独立验收。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Phase 1 首个内存闭环已签收。PR #1 合并提交 0ff1392，签收提交的 12/12 项验证与 67 项测试通过。
<!-- SECTION:FINAL_SUMMARY:END -->
