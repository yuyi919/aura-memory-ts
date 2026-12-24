---
id: TASK-1.2
title: 0.2 冻结 aura-memory@739081e6 89 文件去留清单与 4 份架构 ADR
status: Done
assignee:
  - '@codex'
created_date: '2026-12-19T21:27:53Z'
updated_date: '2026-12-24T12:54:39Z'
labels:
  - phase-0
  - inventory
  - anchoring
milestone: m-0
dependencies:
  - TASK-1.1
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/lib.rs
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
ordinal: 3000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
核对 backlog/docs/plans/doc-1 - Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md 中的 89 文件矩阵（44 PORT / 14 SELECTIVE / 31 DROP）与固定行号锚点，核对 decision-1（TS 边界）、decision-2（锚定防偏移）、decision-3（现成存储方案替代自研后端）、decision-4（Effect v4 三方向 Context 拆分）。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 89 个 src/**/*.rs 文件覆盖率 100%，所有自定义存储/安全/性能文件显式标记为 DROP 或 Replaced
- [x] #2 每个 PORT/SELECTIVE 文件均绑定明确目标 TS 路径与上游固定行号
- [x] #3 decision-1 至 decision-4 草案完整无歧义
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 完成清单核对并在任务 notes 标注待人工确认选型项
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
逐一比对固定 Rust 提交的文件、行数与符号起点，核对 58 个保留文件的主目标和阶段。同步四项决策、路线图和验收说明，保留单模块限制、人工门禁与尚未补齐的 Phase 1 反例。用独立脚本检查清单，复跑文档检查。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
固定 teolex2020/aura-memory@739081e6d9c5ed3b1411f97ac27ea663be36e29f。用 git ls-tree -r --name-only <SHA> src/ 枚举，按 git show <SHA>:<path> 核对矩阵链接、逐文件 LOC 和符号行文本。89/89 文件共 88,340 行，44 PORT、14 SELECTIVE、31 DROP（25 项排除、6 项现成存储接管）。58 个主目标与索引标题一一对应。803 个已列符号起点均命中。21 个文件另有 641 个符号待按阶段核对，其中 Phase 1 有 84 个。本次未评定方法终点及语义等价。

交 TASK-1.3 签收的选择包括模块去留、ADR 0004 分包、Node 26 内置 node:sqlite / 浏览器 IndexedDB / 测试 Map、Storage / Algorithm / LLM 三轴，以及 ADR 0005 的首个闭环差异复核规则。pnpm exec vp test run tests/docs-drift.test.ts 通过 5 项。现有锚点检查无目标时跳过，TASK-2.2、TASK-2.3 负责隔离、锚点和夹具反例。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
冻结 89 文件基线和 58 个规划主路径，统一四项决策、源码锚点语法与夹具目录。逐文件分类和已列符号起点保持不变。保留阶段验收与人工门禁。
<!-- SECTION:FINAL_SUMMARY:END -->
