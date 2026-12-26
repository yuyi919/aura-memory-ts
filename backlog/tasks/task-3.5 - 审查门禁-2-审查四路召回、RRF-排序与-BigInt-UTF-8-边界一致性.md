---
id: TASK-3.5
title: '[审查门禁 2] 审查四路召回、RRF 排序与 BigInt/UTF-8 边界一致性'
status: Done
assignee:
  - '@codex'
created_date: '2026-12-19T21:27:55Z'
updated_date: '2026-12-26T06:29:03Z'
labels:
  - phase-2
  - review-gate
  - human-confirmation
milestone: m-0
dependencies:
  - TASK-3.4
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
  - docs/references/phase-2-review.md
parent_task_id: TASK-3
priority: high
ordinal: 16000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
阶段 2 强制审查门禁：审查 BM25/MinHash/SDR/RRF/Trust 源码锚点与 Golden Tests 结果，核查 64 位整数运算、整小时截断、平局 tie-break 与命名空间零串租。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Phase 2 所有模块 `// @aura-source` 行号校验通过
- [x] #2 命名空间隔离、不可信组上限与只读 recall_as_of 行为验证通过
- [x] #3 用户确认放行 Phase 3 动力学与矛盾治理实现
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 记录审查报告与放行结论至任务 notes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
基于 PR #18 后的代码与 739081e6，重放 Phase 1 和 Phase 2 Rust 输出、Unicode 和系数表，检查 89 个清单条目、803 个显式符号与手写源码和夹具锚点。补回归反例，独立 High 复核 BigInt、UTF-8、排序、隔离、来源分组和历史只读。记录覆盖、未完成项及用户在 PR #3/#4 签收后给出的持续授权。四门禁全绿且无红灯再进入 Phase 3。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
审查记录见 docs/references/phase-2-review.md。固定 739081e6 核验 89 个文件、803 个显式符号起点和 38 个手写 TS 文件。39 份 JSON 均与双跑结果相同，其中 37 份常规、1 份新时钟及 PR #15 留存的两份真实等待 1801 秒输出。Phase 2 的 37 份文件含 621 个顶层 case。重新生成 MinHash 参数和 Unicode 表无差异。Node 26 与 Chromium 156 各通过 764 次比较，包含嵌套路由与时刻。纯 TS BM25 首位直答 15/21，三路 17/21。

High 分别检查 BigInt、UTF-8、平局与截断，以及切域、来源扩池、整小时和只读语义。发现的精确时钟阻塞已由 TASK-3.22 修复并独立重验。新增锚点反例先失败后通过，覆盖未注册文件、样本为空、次锚点越界、错误路径和等号参数。核验不再继承其他仓库的 Git 环境。pnpm peers check 无问题，verify 13/13、816 项通过，含隔离包构建。

用户在签收 PR #3 和 #4 后明确授权按四项门禁自主决定阶段顺序及合并。本轮依该授权确认 Phase 3 放行条件，不另计人工签字。以 PR 最终提交的独立 High、Rust 样本、本地及双平台 CI、描述顶部快照全绿为生效条件，合并后再开工。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
审查结论与限制已归档，已复核的阻塞全部解决。Phase 2 首归类文件为 5 aligned、7 partial/temp、0 todo，后续认知重排等范围仍保留。
<!-- SECTION:FINAL_SUMMARY:END -->
