---
id: TASK-4.17
title: 按显式矛盾边二染色并保守裁决信念
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T10:13:19Z'
updated_date: '2026-12-26T10:22:00Z'
labels:
  - phase-3
  - belief
  - contradiction
  - bfs
milestone: m-0
dependencies:
  - TASK-4.16
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L29-L50
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L453-L525
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1545-L1583
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1638-L1817
documentation:
  - docs/adr/0034-belief-resolution.md
  - docs/references/upstream-issues.md
parent_task_id: TASK-4
priority: high
ordinal: 66000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-4.3 的矛盾治理切片。对单个有效、已授权的证据组，按显式边 BFS 分区并复用信念假设打分。复核奇环、多分量、孤点、无边语义、质量与稳定性，保持认知胜出和事实判断分离。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 原始假设分区、胜者、两条阈值与单精度汇总逐项对齐 Rust，稳定性可延续或清零。
- [x] #2 显式边单连通二分分量可竞争，奇环、多分量、附带孤点强制 Unresolved，证据不丢失。
- [x] #3 业务反例独立验收，拒绝未授权范围和不完整拓扑。文档明确结果只描述共识，未写回事实。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先提取固定 Rust 的私有分组函数，使用固定时钟、公开裁决和反例。核对自环、未知端点、语义回退、模糊关系名与重置历史，按 UTF-8 排序做确定性消解。双跑样本和独立产品测试，复查隔离产物及双端，High 独立签收。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Rust 1.100.1 固定时钟，1/4 线程双跑 32 组，按有效证据得出 65 个假设。另逐项对照 33,867 种图和反方组合。UP-019/020 的六项原始诊断与 8 项业务保护分开验收。Node 26 和 Chromium 156 各 40 项。verify 13/13 通过，85 文件 1,510 项，peers check 通过。High a57a93f Go，独立枚举着色并拒绝 109 个非法输入。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
resolveBelief 对显式矛盾端点作 BFS，保留奇环、多分量、孤点的全部证据并强制未决。按单精度比值和分差裁决，空组清零。无自动分组、事实核验或持久化写入。
<!-- SECTION:FINAL_SUMMARY:END -->
