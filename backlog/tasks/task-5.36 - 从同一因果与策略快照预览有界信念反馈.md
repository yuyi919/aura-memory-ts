---
id: TASK-5.36
title: 从同一因果与策略快照预览有界信念反馈
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T18:05:07Z'
updated_date: '2026-12-26T18:15:28Z'
labels:
  - phase-4
  - maintenance
  - belief
  - feedback
milestone: m-0
dependencies:
  - TASK-5.35
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L77-L81
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1868-L2045
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L2112-L2142
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L474-L506
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1097-L1125
documentation:
  - docs/adr/0066-layer-feedback.md
parent_task_id: TASK-5
priority: high
ordinal: 99000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
接续 TASK-5.3 发现阶段。核对方向、压力、限幅、分摊、波动与稳定性归属，防止负向信号反增信心和误报。只预览，不接入写回或运行时定时器。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 政策、因果信号按实际状态及来源准入，用 f32 对齐请求、限幅、分摊与审计汇总，保留合成原始对照。
- [x] #2 非正信号不抬升低置信度，纯波动不误报升降，信念胜者、状态和连续稳定次数不被改写，多个来源有明确确定顺序。
- [x] #3 复用同一授权域的因果发现和策略投影，遵循撤回和失效状态。无原始提示旁路，不写存储。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
按固定上游公共入口实跑，先分开常规样本与负向反增、纯波动计数、随机顺序诊断。用既有同域快照生成可审计反馈，保留修正排除，按 UTF-8 顺序及 f32 逐步计算。分开原始证据与产品不变量，核验产物、跨端和独立审查。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Rust 1/4 线程 65 组常规与 1 组固定顺序零偏差，另 8 组诊断。扩展 4096 组 8192 条审计明细全等，120 个顺序重放。发现并修复未决信念来源置信度漏校验，首次 verify 的测试链式换行差异经二次格式化已收敛。Node 26、Chromium 156 本轮各 82 项，Phase 4 各 1650 项，peers 无冲突，verify 13/13、158 文件 3242 项。独立 High 树 642c550 逆序核对与公开纠错路径通过。分摊极小值不保证可加，未落存储。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
通过 CausalHistory 预览同一证据的信念反馈与分摊，遵守撤回和手动失效。限制低置信度反增、误计削弱和比例溢出，保持原始裁决及稳定次数。
<!-- SECTION:FINAL_SUMMARY:END -->
