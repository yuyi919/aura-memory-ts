---
id: TASK-5.13
title: 对齐邻域 512 位足迹与拓扑节点 ID，验证无交集时的近似误差
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T12:25:52Z'
updated_date: '2026-12-26T12:33:08Z'
labels:
  - phase-4
  - topology
  - neighbor-mass
  - algorithm
milestone: m-0
dependencies:
  - TASK-5.1
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/neighbor_mass.rs#L14-L39
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/neighbor_mass.rs#L47-L160
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/topology.rs#L53-L76
documentation:
  - docs/adr/0043-neighbor-mass.md
  - docs/references/upstream-issues.md
parent_task_id: TASK-5
priority: high
ordinal: 76000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
完成 TASK-5.2 的邻域原语。按上游实现同一套 64 位 FNV-1a、完整 UTF-8 记录 ID、三个带盐小端输入、8 个 64 位字的足迹和 f32 Jaccard。保留饱和反例，避免把近似信号引入事实合并。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 节点 ID 和邻域输入使用无损 u64，区分整段 UTF-8 和带盐小端 8 字节，拒绝不合法 ID 与孤立代理项。
- [x] #2 8 个字、计数、集合交并和 f32 位值与原版样本完全一致，重复与排列无影响，支持空集。
- [x] #3 锁定无共同邻居也会得到高相似的原版反例，保留估计值，不将其用于身份或合并。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
复核 doc-1 和固定 Rust 公共函数，保留精确位图、计数、f32 位值与拓扑节点 ID。以消重、乱序、高位和不相交序列验证行为，补充精确邻居与位图不可互换的证据。不新增依赖，不改召回、合并或存储。双端、完整 verify 与独立 High 复查。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
记录 ID 20 组、足迹 40 组的 Rust 固定真值均通过原始 1 与 4 线程重放。UP-037 保留 243/414、512/512 和 462/512 的近似反例。独立审查发现初版夹具的裸十六进制不满足规范，改为由 Rust 生成带 0x 前缀的 u64，逐项确认 769 个整数未改值。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
nodeIdFor、NeighborMassFootprint 和 neighborMassRoleSimilarity 与原版逐位对齐。Node 及 Chromium 各 358 项、完整 verify 及独立 High 复核通过。未接入身份、合并或召回。topology.rs 留待边和快照阶段继续。
<!-- SECTION:FINAL_SUMMARY:END -->
