---
id: TASK-1.3
title: '[审查门禁 0] 人工确认模块边界、现成存储原则与 Effect 三方向拆分'
status: Done
assignee:
  - '@codex'
created_date: '2026-12-19T21:27:53Z'
updated_date: '2026-12-24T12:55:14Z'
labels:
  - phase-0
  - review-gate
  - human-confirmation
milestone: m-0
dependencies:
  - TASK-1.2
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
ordinal: 4000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
阶段 0 强制确认门禁。由用户审查并批准 89 文件去留清单、decision-1 的运行时边界、decision-2 的源码锚点与 Golden Fixtures、decision-3 的现成存储目标、decision-4 的 Effect v4 三方向 Context.Service 拆分。未通过前禁止进入 Phase 1。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 用户确认 31 个 DROP/Replaced 模块（安全/性能/自研二进制存储/服务端/FFI）无需移植
- [x] #2 用户确认 Node 26 内置 node:sqlite、浏览器 IndexedDB、内存 Map 测试层与 Storage / Algorithm / LLM 三轴边界
- [x] #3 decision-1 至 decision-4 已按评审结论更新状态
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 在任务 notes 记录用户签收结论后关闭本门禁
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
按 2026-12-24 用户签收逐项记录清单、存储、三轴和核验规则。用 CLI 更新并回读四份决策。确认前置项及本阶段复核证据后关闭门禁，保留 TASK-2.5 人工审批。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-24 用户审阅基于 6691a1c 的重写准备度报告后确认方案并授权收口推送。签收 44 PORT / 14 SELECTIVE / 31 DROP，其中排除 25 项、替换 6 项自研存储实现，保留业务存储职责。Node 26 使用内置 node:sqlite，浏览器目标 IndexedDB，测试用内存 Map。按单模块 Forma + 纯 TS 服务隔离架构，顶层仅 Storage、Algorithm、LLM 三轴。

decision-1 至 decision-4 已通过 CLI 标为 accepted 并回读。首个可用闭环优先采用经验证更简单的方案，保留 Rust 原始期望和差异说明，明确的契约及不变量仍须满足。仅放行 Phase 1。Phase 2 开始前仍需 TASK-2.5 人工签收。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
用户已确认阶段范围、存储方案与三轴架构。四份决策均为 accepted。放行 Phase 1 的模型、契约、验证和内存存储工作，保留 TASK-2.5 人工门禁。
<!-- SECTION:FINAL_SUMMARY:END -->
