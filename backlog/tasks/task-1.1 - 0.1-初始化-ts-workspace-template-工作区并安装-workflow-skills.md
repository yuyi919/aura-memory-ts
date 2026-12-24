---
id: TASK-1.1
title: 0.1 初始化 ts-workspace-template 工作区并安装 workflow-skills
status: Done
assignee:
  - '@codex'
created_date: '2026-12-19T21:27:52Z'
updated_date: '2026-12-24T12:49:39Z'
labels:
  - phase-0
  - bootstrap
  - skills
milestone: m-0
dependencies: []
references:
  - https://github.com/yuyi919/ts-workspace-template
  - https://github.com/yuyi919/workflow-skills
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
parent_task_id: TASK-1
priority: high
ordinal: 2000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
基于 yuyi919/ts-workspace-template 初始化工作区，按 ADR 0004 规划契约、共享工具、服务与平台适配层。核对 yuyi919/workflow-skills 的 backlog-workflow、domain-modeling、vite-plus-workflow、effect-ts、grilling、brainstorming 六个技能和导入的 backlog/。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 工作区 packages/* 已纳入 contract、shared 与 service-forma-spike，验证 Effect v4 单实例并通过 vp check。后续服务包随实现创建。
- [x] #2 已安装并覆盖包括 effect-ts 在内的 6 个必要 workflow-skills
- [x] #3 backlog/ 已导入且 backlog doctor 返回 0 错误、0 依赖环
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 记录本地 Node/pnpm/Effect 版本与 backlog doctor 实测输出
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
按已采纳的 ADR 0004 复核工作区实际分包和 Effect 单实例，校验六个技能、Node/pnpm 版本、vp check、vp test run 及 backlog doctor。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
按用户确认的 ADR 0004 分包修订原单包验收项，未创建空包。pnpm list --depth -1 -r 列出 apps/server、apps/web、packages/contract、packages/shared、packages/service-forma-spike。比对 Git 目录树，backlog-workflow、vite-plus-workflow 与 ts-workspace-template@26cc76a8 相同，domain-modeling、effect-ts、grilling、brainstorming 与 workflow-skills@d65671d2 相同。

Node v26.15.0、pnpm 12.29.0、TypeScript 7.1.2、Vite+ 1.10.0。pnpm exec vp why effect 输出 effect@4.2.1 和 Found 1 version of effect。pnpm peers check 通过。pnpm exec vp check 无格式、lint 或类型错误，pnpm exec vp test run 通过 8 个文件、18 项测试。backlog doctor 输出 No duplicate IDs, self-referential dependencies, or dependency cycles found.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
工作区与六个技能已核验。按 ADR 0004 采用契约、共享工具及隔离的单模块 Spike，Effect 单实例、基础检查、18 项测试与 Backlog 依赖检查通过。后续服务包由实际任务创建。
<!-- SECTION:FINAL_SUMMARY:END -->
