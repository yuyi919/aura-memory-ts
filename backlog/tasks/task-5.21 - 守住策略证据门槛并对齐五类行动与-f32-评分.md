---
id: TASK-5.21
title: 守住策略证据门槛并对齐五类行动与 f32 评分
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T14:12:48Z'
updated_date: '2026-12-26T14:24:02Z'
labels:
  - phase-4
  - policy
  - causal
  - evidence
milestone: m-0
dependencies:
  - TASK-5.20
  - TASK-5.1
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L28-L41
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L286-L347
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L442-L497
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L546-L608
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L659-L682
documentation:
  - docs/adr/0051-policy-evidence.md
parent_task_id: TASK-5
priority: high
ordinal: 84000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
在 TASK-5.3 的第一步，从完整单模式统计判断是否能作为策略依据。对齐上游证据模式、极性、可信度下限和策略评分，拒绝用单条或弱显式关系生成建议。区分缺失的信念和明确的零置信度。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 所有证据模式至少两条支持且强度不低于 f32 的 0.65，保留原版显式旁路的真实反例。
- [x] #2 正负票门槛、行动分类、来源降级、置信度、效用、风险、策略分与状态按原始样本逐位验证。仅无信念背书时才用记录均值。
- [x] #3 独立验证证据和竞争不合格、置信度为 0、未知和低可信来源、f32 临界值及输入合法性。该统计入口不写入或生成面向用户的文案。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
公开 Rust PolicyEngine::discover 固定边界重放，另以实际记录从因果发现起复现显式模式旁路和零信念置信度问题。实现平台中立的只读数值评估，复用因果门控，按 f32 核验。保留诊断和独立业务反例，双端、完整验收和 High 审查。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
UP-055/056 分离原版对照和业务验收。公开 Rust 策略引擎 1/4 线程 50 组零差、3 组诊断，另扫 12,288 组边界。Node 26 与 Chromium 156 各 741 项 Phase 4 通过，verify 13/13 共 2,333 项。独立 High 补验混合输入并指出干净安装须先构建 shared，已补重放步骤且复审 Go。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
单模式只读策略评估已完成。显式关系也须满足支持数与强度，明确的零置信度保留为零。可信来源投影、确定性模板、冲突和浮现另行跟进。
<!-- SECTION:FINAL_SUMMARY:END -->
