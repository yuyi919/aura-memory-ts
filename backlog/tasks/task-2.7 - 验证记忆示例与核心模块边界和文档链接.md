---
id: TASK-2.7
title: 验证记忆示例与核心模块边界和文档链接
status: Done
assignee:
  - '@codex'
created_date: '2026-12-24T16:06:48Z'
updated_date: '2026-12-24T16:35:59Z'
labels:
  - phase-1
  - review-followup
milestone: m-0
dependencies:
  - TASK-2.2
references:
  - https://github.com/yuyi919/aura-memory-ts/pull/1
documentation:
  - docs/adr/0007-memory-slice-runtime.md
parent_task_id: TASK-2
priority: high
ordinal: 34000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
PR #1 复核反馈。明确宿主示例与核心源码边界、锚点和导入校验的范围，核对仓库文档与 PR 的 ADR 引用。根据用户补充，保留 skipLibCheck: true 与 ADR 0007 已有说明，不再增加声明隔离。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 验证 demo.mjs 只走公开包入口，并用反例拒绝 src 反向导入宿主代码。
- [x] #2 明确 @aura-source 的扫描范围、清单检查、反例和限制，记录导入检查覆盖范围。
- [x] #3 检查仓库文档 ADR 引用，阻止工作区绝对路径混入链接。PR 描述随 TASK-2.5 交接同步。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 定向反例和全量验证通过，记录证据与未验证项。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
在现有工作区验证中加入宿主与核心导入反例，核对锚点、依赖与文档链接，重放完整验证。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
用户撤回额外声明隔离要求，移出该试验配置，不改类型检查基线。

先复现 src 能反向引用 demo.mjs、本机存在的绝对路径能通过旧检查。现有 AST 测试已限制示例只能导入服务的公开入口，同时拒绝核心相对引用 demo、配置、测试和 dist。High 复核指出标题与引用式链接漏检，已补反例并在隔离副本逐一确认可拦截。核对内置 Map 与替代存储说明。

node scripts/check-anchors.mjs 核对 10 个手写模块、89 个固定上游文件清单以及两份夹具。@aura-source 为有效标记，验证范围合法性，语义另由独立审查与 Rust 样本比对。pnpm peers check 通过，pnpm run verify 12/12，17 个测试文件 67 项全绿。保留原有 skipLibCheck: true，未加入额外声明隔离配置。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
强化记忆宿主示例、核心源码导入与文档相对链接检查，记录锚点和 AST 实际覆盖范围。67 项本地测试通过。TASK-2.5 负责更新 PR 说明并等待用户签收，未合并。
<!-- SECTION:FINAL_SUMMARY:END -->
