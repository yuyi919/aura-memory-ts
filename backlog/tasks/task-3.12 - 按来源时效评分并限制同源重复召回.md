---
id: TASK-3.12
title: 按来源时效评分并限制同源重复召回
status: Done
assignee:
  - '@codex'
created_date: '2026-12-24T19:06:42Z'
updated_date: '2026-12-24T19:19:07Z'
labels:
  - phase-2
  - recall
  - trust
milestone: m-0
dependencies:
  - TASK-3.11
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/trust.rs#L299-L346
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L653-L853
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/certainty.rs#L288-L307
documentation:
  - docs/adr/0015-recall-trust.md
parent_task_id: TASK-3
priority: high
type: feature
ordinal: 43000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
拆自 TASK-3.4 AC3。为显式装配的多路检索提供受信来源信息，基于 Effect Clock 计算整小时新鲜度并对同主题竞争做候选保护与重复折减。保留无配置行为与下推优先，不改公开写入或持久化格式。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 固定 739081e6 实跑有效信任，覆盖 RFC3339、整小时阈值、来源权重、来源类型、默认值及截断。逐项核对 f32 舍入。
- [x] #2 逐路核对非可信组超过两条才扩池、同主题一手证据替换及折减 0.5^surplus，验证无竞争保留、跨组、转述、同分、图和向量。
- [x] #3 通过 Effect Clock 注入、公开 Layer、胶囊及下推测试，区分当前时间和业务时点。无受信配置时原有路径继续通过。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 记录 ADR、可复现样本与限制，完成本地 verify、隔离产物验证和独立 High 复核。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先锁定真实 Rust compute_effective_trust、discount_repeated_untrusted 与普通 recall_pipeline 的原始结果。对照 trace 仅核各路候选，最终得分以普通管线为准。沿用同域节点快照，把时钟读取留给 Effect，纯 TS 做整小时与 f32 计算，按原始来源分组、有效来源判级。回放双端、隔离包、旧基准和独立 High 复核。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
固定 Rust 739081e6 双跑等同。42 组评分、36 个时间戳、10 组来源及 21 组查询全部在 Node 26 和 Chromium 156 严格相等。候选用 trace 核对，最终结果以含重复衰减的普通管线为准。High 独立复核捕获公开直调时不可枚举字段丢失，锁定反例并修复，复审通过。pnpm peers check、verify 13/13、287 项测试及隔离包通过。

发布复查修正 Rust 样本的清理次序。保留 Corpus 整体，先关存储再移除临时目录。重放 multisignal、tags、fusion、expansion、trust-pipeline 五份夹具，关闭错误归零且既有期望未变。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
通过 trust 配置为四路候选按需扩池及同主题一手证据置换，按 Effect 系统时钟、强度、来源和重复次数评分。未改变默认排名、SQLite 及写入契约。未提供的来源类型按 recorded 处理，已解析可信来源由宿主负责。写入盖章、标签分类和历史激活另行推进。
<!-- SECTION:FINAL_SUMMARY:END -->
