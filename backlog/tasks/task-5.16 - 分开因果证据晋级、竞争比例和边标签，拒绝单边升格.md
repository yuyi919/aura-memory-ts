---
id: TASK-5.16
title: 分开因果证据晋级、竞争比例和边标签，拒绝单边升格
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T12:58:00Z'
updated_date: '2026-12-26T13:07:58Z'
labels:
  - phase-4
  - causal
  - evidence
milestone: m-0
dependencies:
  - TASK-5.15
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L124-L222
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L693-L729
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1078-L1117
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1284-L1403
documentation:
  - docs/adr/0046-causal-evidence.md
parent_task_id: TASK-5
priority: high
ordinal: 79000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-5.2 的证据门控切片。按 causal.rs 核对标准、时间簇与显式信任模式。区分原始与归一化提升度，保留无支持强标签和单链随无关记录升格的原版观测。只做计数投影、标签和状态，不接存储、策略或召回。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 严格模式默认，重复证据、竞争占比、显式优势、签名与极性、0.5/0.75 分界与对应 Rust 样本逐位一致。
- [x] #2 只接受归一化提升度。保留四种分类的原始对照，区分拒绝和可用标签，拒绝无支持与单条链接晋级并提供反例。
- [x] #3 拒绝不可能的计数关系、非有限与越界输入。明确原版竞争比例含义、各模式边界与修正，不触碰业务记录和宿主。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
原始分类 API 与按行原样提取的私有门控对照，公开 discover 复现单边升格。Forma 约束最小投影和结果，TS 严格核对计数关系和 f32 门槛。在缺乏独立重复证据时不晋级，不向业务输出强标签。按 ADR 记意图和取舍，添加 UP 及独立不变量、双端、完整验证和 High 审查。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
ADR 0046 和 UP-039 至 UP-041。52 组固定评分后输入原语、标签和状态逐项相同。12 组观察独立核验含十次公开 discover。修复首轮 High 指出的计数负零并补零支持观测。High 复验通过，15 万次差分、908 组零值符号组合无误差。Node 26.15 与 Chromium 156 各 505 项，含本轮 73 项。verify 13/13，113 文件 2097 项，peers 通过。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
提供同域可信计数的三个模式与晋级门槛，统一归一化提升度，支持数不足时拒绝，正向不占优时不输出 causes。保留原始标签对照。未接入召回或自动动作。
<!-- SECTION:FINAL_SUMMARY:END -->
