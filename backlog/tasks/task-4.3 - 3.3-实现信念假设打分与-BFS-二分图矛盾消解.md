---
id: TASK-4.3
title: 3.3 实现信念假设打分与 BFS 二分图矛盾消解
status: Done
assignee:
  - '@codex'
created_date: '2026-12-19T21:27:56Z'
updated_date: '2026-12-26T10:35:45Z'
labels:
  - phase-3
  - belief
  - contradiction
milestone: m-0
dependencies:
  - TASK-4.1
  - TASK-4.2
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L27
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/epistemic_runtime.rs#L24
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
  - docs/adr/0035-belief-inspection.md
parent_task_id: TASK-4
priority: high
ordinal: 20000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
对照 belief.rs:L27-L3517 与 epistemic_runtime.rs:L24-L891 实现基于 valid_from ?? created_at（严禁使用 last_activated）的假设打分公式、显式 contradicts 边 BFS 二染色（仅单连通二分分量拆分，奇环/不连通保持 Unresolved）及胜出判定。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 信念时效衰减严格锚定 valid_from ?? created_at，复现防陈旧规则自增强机制
- [x] #2 BFS 二染色正确识别奇环与多连通分量并置为 BeliefState.Unresolved
- [x] #3 epistemic_runtime 波动率分带与矛盾簇汇总与原结构一致
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 补充二分图冲突测试集（双节点、链式、奇环三方冲突、接近平局）
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
依次验证固定时钟假设计算、显式矛盾拓扑与裁决、波动率分带和簇摘要。各切片分别记录 Rust 样本、产品不变量与独立 High 结论，最后在 TASK-4.4 复核 Phase 3。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
TASK-4.16 已交付评分与时钟防护，见 ADR 0033。26 组 Rust 假设和 8 个独立业务用例双端通过。剩余 BFS 裁决和 epistemic_runtime 摘要。

TASK-4.17 与 ADR 0034 覆盖显式边、链、奇环、孤点、多分量和接近平局，32 组 Rust 严格一致，独立小图检查通过。余下波动率分带和矛盾簇汇总。

TASK-4.18 完成分带、矛盾簇与摘要。TASK-4.16 至 4.18 共 26+32+31=89 组 Rust 样本，另有 8+8+9=25 项独立不变量，均在 Node 与 Chromium 重放。verify 13/13，最终本地 1550 项。按 ADR 0033–0035 保持只读授权投影，自动选组、反馈和其它运行时查询仍为部分实现。阶段放行由 TASK-4.4 复核。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
完成证据生效时间假设打分、显式矛盾 BFS 二染色与单精度判定、波动率分带和矛盾簇汇总。奇环、多分量或孤点强制未决，不将胜出等同于事实确认。
<!-- SECTION:FINAL_SUMMARY:END -->
