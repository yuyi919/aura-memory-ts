---
id: TASK-5.3
title: 4.3 实现策略提示模板、零 LLM 洞察与确定性维护编排
status: In Progress
assignee:
  - '@codex'
created_date: '2026-12-19T21:27:58Z'
updated_date: '2026-12-26T16:00:36Z'
labels:
  - phase-4
  - policy
  - insights
  - maintenance
milestone: m-0
dependencies:
  - TASK-5.1
  - TASK-5.2
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L47
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L14
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L36
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
  - docs/adr/0052-policy-hints.md
  - docs/adr/0057-cross-domain-insights.md
parent_task_id: TASK-5
priority: medium
ordinal: 25000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
对照 policy.rs:L47-L2331、insights.rs:L14-L1012、background_brain.rs:L25-L2084、maintenance_service.rs:L36-L1082 及可选 learner/semantic_learner/cortex 实现因果到 Avoid/VerifyFirst/Prefer/Recommend/Warn 映射、Phase 0/1/2 洞察检测与 Initial -> Discovery -> PostDiscovery 维护流水线。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 PolicyHint 仅从 causal_strength>=0.65 && support>=2 生成，文案 100% 由确定性模板输出且只读
- [x] #2 insights.rs 完整覆盖衰减风险、晋升候选、冲突、图枢纽、因果链与低标签高连接 serendipity
- [ ] #3 MaintenanceService 通过 Effect.gen 编排单次确定性维护并产出 ReflectionDigest
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 补充完整维护周期集成测试与浮现配额校验（总 10 / 单域 3）
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先用 TASK-5.21 固定策略准入与评分。再复用带来源和撤销信息的发现，实现可核验的文案、冲突抑制与按域浮现。之后对照三期洞察检测，最后由 Effect 组织单次确定性维护，并核验全周期只读结果及配额。各片保留上游真实重放、产品不变量、完整 verify 和独立 High 审查。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
TASK-5.21、TASK-5.22 已完成策略证据与提示模板。准入要求 f32 强度至少 0.65 且支持数至少两条，来源、撤销与文案由同一授权快照只读重算。浮现配额、洞察与维护仍开放。

TASK-5.25 至 TASK-5.27 覆盖 14 个检测器和三阶段汇总。保留原始诊断与独立产品不变量。下一步验证维护趋势、反思摘要以及单轮编排与配额。
<!-- SECTION:NOTES:END -->
