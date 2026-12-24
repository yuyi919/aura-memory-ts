---
id: TASK-1
title: 'Phase 0: 项目脚手架初始化、工作流技能安装与源码基线冻结'
status: Done
assignee:
  - '@codex'
created_date: '2026-12-19T21:27:52Z'
updated_date: '2026-12-24T12:58:03Z'
labels:
  - phase-0
  - orchestration
  - bootstrap
milestone: m-0
dependencies: []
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
priority: high
ordinal: 1000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
基于 yuyi919/ts-workspace-template 初始化工作区，安装 yuyi919/workflow-skills 必要技能（含 effect-ts v4），并冻结 teolex2020/aura-memory@739081e6d9c5ed3b1411f97ac27ea663be36e29f 的 89 文件去留清单、Effect 三方向边界与现成存储原则。本阶段仅做编排与基线确认。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 本地工作区已从 yuyi919/ts-workspace-template 启动并通过基础检查（vp check / vp test run）
- [x] #2 已安装并覆盖必要 workflow-skills（含 backlog-workflow, domain-modeling, vite-plus-workflow, effect-ts, grilling, brainstorming）
- [x] #3 89 文件分类清单与 4 份架构 ADR 通过人工审查门禁 TASK-1.3
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 所有 Phase 0 子任务与门禁 TASK-1.3 完成且 backlog doctor 0 报错
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
依照用户签收和 ADR 0004/0005 分步验收脚手架、冻结 89 文件矩阵和四项决策。逐项回读子任务，独立复核门禁，运行 peers check、verify、独立制品 smoke 与 backlog doctor。只开放 Phase 1。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-24，TASK-1.1、TASK-1.2、TASK-1.3 逐项验收。工作区通过 pnpm peers check、pnpm run verify（10/10，8 个文件 18 项测试）、pnpm --dir packages/service-forma-spike run smoke 与 pnpm exec tsc -p packages/service-forma-spike。git diff --exit-code -- packages pnpm-lock.yaml 通过。backlog doctor 未发现重复 ID、自依赖或依赖环。

后续任务保持 To Do。TASK-2.2 补跨包隔离反例，TASK-2.3 补源码与 Golden Fixtures 校验。上游 ngram.rs:L58-L84 按 UTF-8 字节切窗，已统一 TASK-3 与 TASK-3.2 的表述和共享 encodeUtf8 入口。

独立 High 只读复核通过。补明未导出移植函数也要标注锚点、内存层测试无需外部服务或数据库，并区分根 smoke 与试验包 smoke 的验证范围。复查五个 build:unit、Web 单独构建三个目标及四个开发监听，已同步仓库入口说明。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Phase 0 已签收。完成工作区、六项技能、44/14/31 源码清单、58 个主目标与四项决策的核验。基础测试、全量验证、独立消费及任务依赖检查均通过。下一步从 TASK-2.1 进入 Phase 1，按 TASK-2.5 人工门禁决定是否开放 Phase 2。
<!-- SECTION:FINAL_SUMMARY:END -->
