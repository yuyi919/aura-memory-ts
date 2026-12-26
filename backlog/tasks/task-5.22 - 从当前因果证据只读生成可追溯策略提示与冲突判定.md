---
id: TASK-5.22
title: 从当前因果证据只读生成可追溯策略提示与冲突判定
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T14:26:55Z'
updated_date: '2026-12-26T14:45:06Z'
labels:
  - phase-4
  - causal
  - policy
milestone: m-0
dependencies:
  - TASK-5.21
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L270-L435
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L501-L634
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L636-L831
documentation:
  - docs/adr/0052-policy-hints.md
parent_task_id: TASK-5
priority: high
ordinal: 85000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
落实 TASK-5.3 第一项。复用来源可信度、完整同域窗口、信念与有效的因果模式，生成五类确定性模板。保留原始样本，单独验证撤销、冲突和风险文案。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 按同域活动证据生成提示，完整追溯记录、因果、信念与稳定概念来源。撤销不产生提示，不修改记录与历史。
- [x] #2 五类模板、ID、来源下限、状态及数值对照原版公开引擎。低可信来源不得捏造负面风险。
- [x] #3 验证同域重叠原因冲突、平票与标签并列的确定性、Unicode 80 字符、缺失来源、撤销重放和跨域拒绝。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
以原版公开因果及策略引擎联合导出样本。复查域和冲突平票的随机性、低可信正向文案。只读重算同一窗口证据，复用评分、核对来源，输出可追溯提示。以独立负例和双端测试验收。浮现配额单独处理。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
UP-057 至 UP-060。固定 Rust 公开双引擎 1/4 线程 30 组、27 条策略零偏差，4 组问题观测另计。完整 verify 13/13，Node 与 Chromium 通过本轮 43 项。High 复核发现正例沿用不同信念统计，已改为同一批真实裁决并复用聚合与键核验。82 信念截断的 1 ULP 反例也已锁定，独立复审通过。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
同一 CausalHistory 上只读重算、核验撤销与支持来源、生成确定性模板并处理冲突。完整审计结果尚不直接对外分发。宿主须在同 ID 换边等证据变动后重新发现。
<!-- SECTION:FINAL_SUMMARY:END -->
