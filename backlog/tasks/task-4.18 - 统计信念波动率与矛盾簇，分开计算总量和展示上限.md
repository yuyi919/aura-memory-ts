---
id: TASK-4.18
title: 统计信念波动率与矛盾簇，分开计算总量和展示上限
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T10:24:43Z'
updated_date: '2026-12-26T10:35:30Z'
labels:
  - phase-3
  - belief
  - epistemic
  - clusters
milestone: m-0
dependencies:
  - TASK-4.17
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/epistemic_runtime.rs#L24-L61
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/epistemic_runtime.rs#L240-L469
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L635-L648
documentation:
  - docs/adr/0035-belief-inspection.md
  - docs/references/upstream-issues.md
parent_task_id: TASK-4
priority: high
ordinal: 67000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
收口 TASK-4.3 的运行时读侧。以调用方提供的同域信念和标签投影为准，对齐原版分带、低稳定性、连通规则与簇摘要。修正总数随返回上限截断的问题，保证域及身份不因字符串拼接而混淆。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 波动率低中高分带、状态、低稳定性及均值按固定顺序逐位对齐，Rust 原函数样本可重放。
- [x] #2 矛盾簇按同域共享记录或标签传递闭包生成，稳定 ID、排序、质量与标签输出受测。
- [x] #3 拒绝越界、悬空和身份不明的输入，独立验证总量与列表截断隔离，记录上游诊断与决策。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
提取固定 Rust 两个方法，确定信念和集合迭代顺序，公开运行时交叉验证。覆盖阈值相邻单精度、空集、跨域、共享记录、共享标签、稳定性和上限，核对未截断计数及确定性 ID、排序。记录原始诊断、ADR 和未覆盖项。复验 4.3、双端和独立 High。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Rust 1.100.1 固定开发构建双跑 31 组严格一致，25 组公开运行时交叉核对。UP-021 至 023 覆盖计数截断、手工域名及键错位，额外 4096 个图发现 3144 个原始键数组顺序不同。保留原值并验证 TS 的 ID 配对。High 首审识别负零差异，3 组带符号样本先失败 2 组，修正后复审 2feba14 Go，追加独立 16 个零组合与 500 个图通过。Node 26 与 Chromium 156 各 40 个检查，verify 13/13，87 文件 1550 项，peers check 通过。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
inspectBeliefs 只读同域信念及记录标签，按波动率、稳定性、共享关系生成摘要与矛盾簇，准确汇总全部候选。覆盖 TASK-4.3 AC3。完整引擎、概念、策略或因果读侧另计。
<!-- SECTION:FINAL_SUMMARY:END -->
