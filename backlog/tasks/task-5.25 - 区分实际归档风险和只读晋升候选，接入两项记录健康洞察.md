---
id: TASK-5.25
title: 区分实际归档风险和只读晋升候选，接入两项记录健康洞察
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T15:18:42Z'
updated_date: '2026-12-26T15:28:56Z'
labels:
  - phase-4
  - insights
  - health
milestone: m-0
dependencies:
  - TASK-5.23
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L14-L65
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L94-L146
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L433-L493
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/guards.rs#L131-L144
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L97-L119
documentation:
  - docs/adr/0055-record-health-insights.md
parent_task_id: TASK-5
priority: high
ordinal: 88000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
对照 insights.rs 的记录健康检测。复用已核验的衰减保护与晋升资格输入，使受保护记录不会被误报为有归档风险。保留 can_promote 和受治理自动晋升的区别。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 实际运行上游健康检测，覆盖 0.05、0.15、0.7 的相邻 f32、层级与访问次数。原始结果仅规范化无序集合。
- [x] #2 独立保留六类受保护记录的误报实证。正常风险的成员、计数和描述经修正保持一致，不改变衰减或自动晋升规则。
- [x] #3 纯 TS 入口拒绝跨域和不一致的记录，保持只读、稳定顺序与无副作用。晋升候选不触发自动执行。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
用同一批记录直接比较原始 detect_phase0、六类 is_lifecycle_protected 与衰减结果。对普通样本按上游 f32 边界和原始文案验证，规范化随机顺序。先锁反例，复用现有受权快照和数值原语，补齐单域、不可变输入与只读提示门禁。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
固定 Rust 33 组 51 条输入、22 条洞察零偏差。UP-066 六个单例和一次混合误报单列。High 首审发现父层访问器可能改写嵌套记录，3 组反例先失败后修正，复审 21 组均未调用 getter，另验证 8448 种组合。独立包检查补齐私有符号，最终 High 通过。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
健康检测共两项，复用单域快照、实际归档保护和基础晋升资格。Rust 双跑、Node 与 Chromium 各 907 项、verify 13/13 共 2499 项、独立 High 通过。只读入口不执行自动晋升。关系与跨域分析仍在 TASK-5.3。
<!-- SECTION:FINAL_SUMMARY:END -->
