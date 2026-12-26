---
id: TASK-5.14
title: 对齐内存拓扑图边变更、精确邻居集合与确定性加权重叠
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T12:35:49Z'
updated_date: '2026-12-26T12:44:33Z'
labels:
  - phase-4
  - topology
  - graph
  - algorithm
milestone: m-0
dependencies:
  - TASK-5.13
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/topology.rs#L78-L198
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/topology.rs#L200-L338
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/topology.rs#L340-L486
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/topology.rs#L491-L585
documentation:
  - docs/adr/0044-ordered-topology.md
  - docs/references/upstream-issues.md
parent_task_id: TASK-5
priority: high
ordinal: 77000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
基于 TASK-5.13 的 u64 节点 ID，移植 topology.rs 的独立邻接图。支持成对连接、强化、削弱、全局衰减、删除与显式重接。以原版图核对精确 Tanimoto 和加权重叠。宿主存储留给后续持久化切片。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 验证 u64 节点、边权和变更参数。成对写入、权重封顶、阈值保留和有向删除计数与 Rust 一致。非法操作原子失败。
- [x] #2 移除与显式重接不留下悬空引用或自环，冲突取较大权重，保留邻接顺序。未知节点查询返回空。
- [x] #3 原始 Rust 可比样本零偏差，精确与加权重叠独立验证，固定排序后 f32 位值可重复，保留随机遍历证据。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先存储直接 API 的有序边和 f32 输出，复现 HashSet 累加顺序漂移。固定 Rust 副本只以有序集合替代加权遍历，保留实际调用两种位值。应用内用 Map 保留每行登记顺序，完整校验后才进行成对变更，不接入记录合并或自动召回。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
20 组公开 API（116 步，30 次错误）零偏差，另 7 组固定升序的加权重叠对照零偏差。UP-038 原始观测单列，64 个进程均复现两个 f32 位值。独立 High 追加 100,000 步随机差分通过，已补清理后未知节点邻接断言。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
完成独立内存 Topology。64 种四节点简单图共 600 个有效重接方向、参数失败原子性、符号零和相似度均验证。Node 与 Chromium 各 393 项。本地 verify 通过。未改存储和记录合并。
<!-- SECTION:FINAL_SUMMARY:END -->
