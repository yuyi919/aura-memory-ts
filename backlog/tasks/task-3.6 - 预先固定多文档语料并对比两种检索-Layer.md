---
id: TASK-3.6
title: 预先固定多文档语料并对比两种检索 Layer
status: Done
assignee:
  - '@codex'
created_date: '2026-12-24T16:46:53Z'
updated_date: '2026-12-24T17:01:01Z'
labels:
  - phase-2
  - lexical
  - evaluation
milestone: m-0
dependencies:
  - TASK-2.5
documentation:
  - docs/adr/0007-memory-slice-runtime.md
  - fixtures/evaluation/README.md
  - scripts/fixtures/README.md
parent_task_id: TASK-3
priority: high
type: spike
ordinal: 36000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
比较当前公开入口下纯 TS BM25 与 MiniSearch 的多文档检索质量、行为与胶囊影响。使用预先标注的合成语料，分离与 Rust 对齐的验证，不扩展到四路召回。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 运行前固定查询、意图、分级相关性、判定规则与独立行为对照。标注不以任一实现的输出为依据。
- [x] #2 同一批记录和查询经两条真实 Effect Layer 重放，输出首位直接命中、Recall@3、nDCG@3 和成员、顺序、胶囊差异。
- [x] #3 验证可见性、截断、逆序稳定性和空结果，指标有独立反例，证据可离线复跑。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 报告合成数据局限、失败项及验证结果，独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
独立 High 先按意图编写分级语料，按相关性审核并冻结后才运行两条检索路径。全部记录用公开入口写入，按相同条件测量与逆序重放。用手算反例核对指标，重放隔离、时间和胶囊边界，保留差异和方法记录。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
在 879c84c 冻结 40 条记录和 21 题分级相关性，随后用 pnpm run eval:lexical 比较打包后的两条路径。首位直接命中均 15/21，TS 与 MiniSearch 的 Recall@3 分别为 0.7222 / 0.6984，nDCG@3 为 0.7263 / 0.7100。两次独立重放固定 Rust 提交产物字节一致，TS 21 题顺序和 53 个分数严格相等。q05/q12 都漏召。合成数据不代表生产和性能。

独立 High 核对分母、排序、隔离及生成器，发现平分时 ID 影响结论、两端胶囊同时清空也可能通过。已锁定 q04、q08 的保留项和预算，并新增事后互换 m11/m25 ID 再映回原文的对照，三项指标逐题打平。锚点检查新增错误版本反例。pnpm run verify 12/12，19 个测试文件共 78 项通过。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
已交付可复跑的多文档质量评测和 Rust 真值。两条线首位和胶囊 ID 相同，q07 MiniSearch 排序更好，q08 仅纯 TS 找到负责人。差异受平局键影响，建议优先统一纯 TS，保留显式适配器。运行时决策与下推边界由 TASK-3.7 承接。
<!-- SECTION:FINAL_SUMMARY:END -->
