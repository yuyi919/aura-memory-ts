---
id: TASK-1.1
title: 0.1 初始化 ts-workspace-template 工作区并安装 workflow-skills
status: To Do
assignee: []
created_date: '2026-12-19T21:27:52Z'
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
在本地克隆私有模板 yuyi919/ts-workspace-template，规划 packages/aura-core 与平台适配层包路径，从 yuyi919/workflow-skills 覆盖安装 backlog-workflow、domain-modeling、vite-plus-workflow、effect-ts、grilling、brainstorming 技能，导入 backlog/ 并运行 backlog doctor 校验。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 工作区配置已纳入 packages/aura-core 并声明 effect@4 依赖，通过 vp check
- [ ] #2 已安装并覆盖包括 effect-ts 在内的 6 个必要 workflow-skills
- [ ] #3 backlog/ 已导入且 backlog doctor 返回 0 错误、0 依赖环
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 记录本地 Node/pnpm/Effect 版本与 backlog doctor 实测输出
<!-- DOD:END -->
