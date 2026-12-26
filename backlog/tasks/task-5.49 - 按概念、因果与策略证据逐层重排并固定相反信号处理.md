---
id: TASK-5.49
title: 按概念、因果与策略证据逐层重排并固定相反信号处理
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T21:25:31Z'
updated_date: '2026-12-26T21:42:28Z'
labels:
  - phase-4
  - rerank
  - concept
  - causal
  - policy
milestone: m-0
dependencies:
  - TASK-5.48
  - TASK-5.19
  - TASK-5.38
  - TASK-5.39
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L2325-L2558
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L2560-L2811
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L2813-L3055
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall_service.rs#L179-L199
documentation:
  - docs/adr/0079-cognitive-rerank-signals.md
parent_task_id: TASK-5
priority: high
ordinal: 112000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
延续 TASK-5.48 的单域预览，按 recall_service.rs 既定顺序处理四层开关，当前步骤补齐后三层独立触发、分数、报告与叠加。保留 Rust 的因果强候选漏用与策略方向摇摆对照，不提前修改宿主和默认召回。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 在同域候选页按概念、因果、策略顺序逐层重排，完整保留关闭行为和每层 ±2 上限。合规的原始次序、调整值和报告位型零偏差。
- [x] #2 独立重放因果候选未应用及跨策略方向随机的原版行为，明确上游意图与安全取舍，不保留错误模式。
- [x] #3 对跨域、缺失支持、重复或不一致状态拒绝，确认组合时的移位、覆盖和报告。记录 ADR 和上游问题并通过双端验证。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
使用真实 Rust 概念、因果和策略入口逐项导出合规样本。将 0.65 强因果候选被跳过、不同原因共享记录时加降分随机和越界情况另列实验。TS 复用现有实体与门禁进行作用域、隶属和状态核验；所有信号共用逐位 f32 算法、平局与每层位移上限。通过反例、联合重放、独立 High 及双平台验证后再做服务集成。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Rust 739081e6 在 1、4 线程逐字节复现，392 条命中与 106 份报告零偏差。UP-135 至 UP-138 区分越界、候选失效、方向摇摆与端点证伪。27 组发现的 88 个时点逐层联动。独立 High 首轮发现配对支持上限和证伪来源校验缺失，补 5 个反例、唯一触发和域一致性后，5ca75187 复审 GO，另验 1,024 组 Rust 分数及报告。pnpm peers check 无问题，pnpm run verify 13/13，185 文件 4,043 项，Node/Chromium 各 100 项，本阶段累计各 2,446 项。外部授权、仅宿主可见的世界判定与记录版本绑定仍需由宿主保证。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
按信念、概念、因果、策略顺序支持全部 16 种开关。81 组合规结果逐位一致，10 组原始反例独立保留，位移和证伪保护纳入 verify。复审通过。运行时接入续由 TASK-5.4 推进。
<!-- SECTION:FINAL_SUMMARY:END -->
