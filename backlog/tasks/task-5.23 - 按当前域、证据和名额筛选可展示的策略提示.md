---
id: TASK-5.23
title: 按当前域、证据和名额筛选可展示的策略提示
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T14:48:11Z'
updated_date: '2026-12-26T14:59:34Z'
labels:
  - phase-4
  - policy
  - surface
milestone: m-0
dependencies:
  - TASK-5.22
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L887-L940
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L942-L1069
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L9704-L9725
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/epistemic_runtime.rs#L807-L817
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L1018-L1072
documentation:
  - docs/adr/0053-policy-surface.md
parent_task_id: TASK-5
priority: high
ordinal: 86000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
落实 TASK-5.3 的策略浮现边界。限定单个获授权的命名空间，复用只读发现。完整验证状态与证据、排序、去重、每域三条和总计十条上限。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 只展示同域、当前有效、来源充分的稳定或强候选提示，拒绝与抑制均不展示。复用当前撤销记录，不接受外部已评分列表作为公共入口。
- [x] #2 对齐排序、强候选双阈值和来源标记；上限总计 10、单域 3，去重与 Unicode 截断通过边界测试。
- [x] #3 原版公开入口和真实记忆到策略提示均有重放，文档说明差异，测试拒绝跨域和无效输入。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
独立重放公开 Rust surface_policy_hints_filtered 的临界情况。检查截断后的可见文案与重复项，核对生命周期、同分排序和未核实来源。仅从同一实例重新计算有效提示，保持宿主中立。用生成提示和原始边界两层验收。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
UP-061 至 UP-064。固定 Rust 1/4 线程 32 组展示原语及 9 组真实发现零差，长域名与超额去重另记 2 组观测。Node 26、Chromium 156 各通过本轮 49 项。verify 13/13，132 文件 2,425 项。独立 High 复核 Go 并重放上轮 30 组发现，低可信提示均使用 verify。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
单一授权上下文中按当前证据过滤、排序、去重，每个主题域最多 3 条、合计 10 条。保留核验理由，未分发的提示不占名额。不写入记忆。独立提示撤回与完整维护周期仍另行推进。
<!-- SECTION:FINAL_SUMMARY:END -->
