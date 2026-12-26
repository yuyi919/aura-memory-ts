---
id: TASK-5.19
title: 串联因果发现并隔离相反假设与冲突身份
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T13:39:39Z'
updated_date: '2026-12-26T13:52:53Z'
labels:
  - phase-4
  - causal
  - discovery
milestone: m-0
dependencies:
  - TASK-5.18
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L607-L787
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L964-L1151
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1436-L1448
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1820-L1839
documentation:
  - docs/adr/0049-causal-discovery.md
parent_task_id: TASK-5
priority: high
ordinal: 82000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
在 TASK-5.2 的同域预算内，将因果抽边、胜出假设归组、显式竞争计数、评分与门控组成只读发现。保留上游键与数值对照，复现分隔符与落败假设误合并。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 同域发现全过程使用一份快照。只合并胜出证据，区分孤立记录和信念，排除组内自环并保留来源。
- [x] #2 逐项复核显式竞争、分组 ID、时间与数值、门控和报告。结果不随输入顺序改变，预算不因分组而重置。
- [x] #3 保存原版误合并、身份碰撞的可重复观测。验证来源、边界与非法输入，保持无宿主、无隐式写入和无召回变更。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
固定原版公开 discover 采样。以现有 BeliefResolution 为输入，只给胜出假设的证据归组。使用不歧义的端点身份和明确排序，合计同因多结果的显式反证并输出可追溯的报告。记录台账与 ADR，复核性能界限、业务不变量及双端行为。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
25 组原版公开发现，30 个模式的键、ID、来源、计数与各 f32 位值相等。10 组问题观测另列。High 首审发现三组强制未决和非 f32 门槛可造假，两例先红后绿。复审 Go，并在额外 256 组矛盾与 200 组随机窗口重放通过。Node 与 Chromium 分别通过 Phase 4 的 642 项及信念相关 75 项。verify 13/13，122 文件 2,234 项。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
完成单域只读因果发现，复用信念胜方与显式竞争，修正 UP-049 至 UP-052。仍需将人工失效与来源删除独立接入后续策略层。
<!-- SECTION:FINAL_SUMMARY:END -->
