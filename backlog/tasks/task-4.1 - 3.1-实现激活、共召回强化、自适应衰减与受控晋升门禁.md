---
id: TASK-4.1
title: 3.1 实现激活、共召回强化、自适应衰减与受控晋升门禁
status: Done
assignee:
  - '@codex'
created_date: '2026-12-19T21:27:56Z'
updated_date: '2026-12-26T07:37:05Z'
labels:
  - phase-3
  - decay
  - promotion
milestone: m-0
dependencies:
  - TASK-3.5
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L35
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/consolidation.rs#L12
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/gates.rs#L8
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L87
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
  - docs/adr/0024-record-dynamics.md
  - docs/adr/0025-maintenance-decay.md
  - docs/adr/0026-temporal-feedback.md
  - docs/adr/0027-controlled-consolidation.md
  - docs/adr/0028-stability-and-retention.md
parent_task_id: TASK-4
priority: high
ordinal: 18000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
对照 record.rs:L328-L475、maintenance_service.rs:L87-L130、consolidation.rs:L12-L295、retention.rs:L7-L31、gates.rs:L8-L38 实现：activate()（EMA alpha=0.3 且受 feedback_negative <= feedback_positive 约束）、Top-10 共召回边强化 w+0.05(1-w)、两个独立的衰减方法——apply_decay()（旧版频率/层级/0.03*salience）与 apply_route_state_decay()（maintenance_service.rs:L104 实际调用，按 RouteStateClass: Refuted=1.0 / Confirmed=0.98 / EvidenceDebt=0.90 / Candidate=0.80），维护期边权重衰减（删除 <0.05 或已归档边，存活边 *0.99）与伤疤防归档保护，以及 auto_promotion_block_reason 晋升拦截规则。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 严格拆分 apply_decay()（L361-L371）与 apply_route_state_decay()（L413-L424），维护循环默认调用 apply_route_state_decay()，禁止将两者公式混写
- [x] #2 pinned、Identity 与 Refuted 伤疤记录衰减保留率严格为 1.0 且维护期不被归档删除（L112 保护）
- [x] #3 activate() 在 feedback_negative > feedback_positive 时不提升 strength（L348）；维护期删除 <0.05 或指向归档节点的边并将存活边乘以 0.99（L116-L129）
- [x] #4 晋升至 Domain/Identity 时对 contradiction / conflict_mass>0 / volatility>=0.20 实施硬拦截；晋升至 Identity 额外校验 activation_count>=20 && strength>=0.9
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 补充时间推进模拟测试与晋升拦截边界测试
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先以授权的记录快照复现 Level、importance、独立的两条衰减和晋升原因。第二步复核激活反馈，按维护阶段原顺序推进归档、边清理和晋升。另对照 consolidation、gates 与 retention。保持原公共契约及 doc-1 不变，按步骤验收。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-21 交叉核对 doc-3（GPT 报告）与本地源码后修正：原描述误将 apply_decay() 与 RouteStateClass 混为一体；已按 record.rs:L328-L424 与 maintenance_service.rs:L104-L129 精确拆分为双轨衰减并补齐负反馈抑制与边权重 *0.99 衰减。

TASK-4.5 已对齐两种独立的单步衰减及当前晋升门禁。Working 晋升不被冲突拦截，Domain、Identity 防线及其原因顺序经相邻 f32 样本复核。批量维护、归档与边衰减验收仍开放。

TASK-4.6 以固定 Rust 维护段和完整初始流程交叉验证批量路由衰减、生命保护、归档集合与边清理。AC3 边衰减已对齐，反馈部分将进一步通过时序 Layer 端到端复核。consolidation、gates、retention 还需专门验收。

TASK-4.6 的维护边处理和 TASK-4.7 的反馈激活合并满足 AC3。TASK-4.5 晋升边界、时间推进及当前反馈测试覆盖 DoD。完整子任务仍待 consolidation、gates、retention 补齐。

TASK-4.8 受控合并已按原始签名遍历、事务日志及逐帧重开验证。剩余 gates.rs 与 retention.rs 的阈值和启用条件需独立核查。

TASK-4.9 完成两个只读模块，TASK-4.10 修复激活 u32 上限问题。合计新增 47 组真实样本。复核 TASK-4.5 至 TASK-4.10 和 ADR 0024 至 0028 后通过，完整跨阶段维护编排留给 TASK-5.3。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
已按原始规则分别实现两种衰减，核验伤疤保护、归档、边清理、反馈抑制激活、共召回与受控晋升。补齐按签名顺序的受控合并、稳定性阈值及保留策略启用判断。Node 与 Chromium 重放，verify 13/13，979 项测试通过，独立 High 审查无阻断项。未接入后台清理或自动删除。
<!-- SECTION:FINAL_SUMMARY:END -->
