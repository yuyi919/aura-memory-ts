---
id: TASK-5.38
title: 从当前赢家证据发现概念，隔离落败假设的词项与支持量
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T18:34:52Z'
updated_date: '2026-12-26T18:46:53Z'
labels:
  - phase-4
  - maintenance
  - concept
  - belief
milestone: m-0
dependencies:
  - TASK-5.37
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L515-L518
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L573-L672
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L780-L831
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L891-L1001
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L373-L400
documentation:
  - docs/adr/0068-winner-concepts.md
parent_task_id: TASK-5
priority: high
ordinal: 101000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
接续 TASK-5.3，连接同域 BeliefRound 与概念发现、策略来源校验。对照真实 Rust 两轮更新，避免未胜出的词项和支持质量促成稳定概念。保留全部裁决证据供审计。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 将同域单轮裁决中的当前赢家投影到概念，逐项核对正常路径筛选、身份、来源、词项和数值。
- [x] #2 禁止落败假设单独促成概念或贡献支持量。拒绝错误域、旧赢家和缺失外部判定，排除已证伪目标，未核实来源保持标识。
- [x] #3 概念和策略核对同一份赢家成员及支持量，保持原裁决、分数、总支持和纠错边界不变，保留原版反例。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
固定上游双轮 BeliefEngine 和 ConceptEngine 生成正常样本，分开留证落败词项误聚与支持量改变等级。只从当前赢家取得记录和支持量，核验同域胜者判定，复用既有概念算法和策略投影。覆盖来源变化、跨域、证伪与位型，核对真实产物。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
固定上游 739081e6 只注入信念时钟，1/4 线程各重放 33 组 80 轮，23 个概念，正常样本零偏差。UP-106 至 108 各两组另计。直接概念入口新增证伪用例先复现 2 个种子再修为 1 个。Node 26 和 Chromium 156 各 45 项，本地 Phase 4 合测各 1750 项，verify 13/13 共 3342 项。独立 High 复测 350 项和 16 种证伪组合，低层说明澄清后 bb355f7 复核 Go。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
新增同一轮赢家到概念的投影，隔离落败成员及支持量、已证伪来源，策略按当前胜出证据复核。保留全部原始裁决和三对差异样本。
<!-- SECTION:FINAL_SUMMARY:END -->
