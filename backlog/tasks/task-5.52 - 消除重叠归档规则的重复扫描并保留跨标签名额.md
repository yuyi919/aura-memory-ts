---
id: TASK-5.52
title: 消除重叠归档规则的重复扫描并保留跨标签名额
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T22:39:19Z'
updated_date: '2026-12-26T22:47:38Z'
labels:
  - phase-4
  - maintenance
  - archive
  - performance
milestone: m-0
dependencies:
  - TASK-5.33
  - TASK-5.41
  - TASK-5.42
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1164-L1260
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L574-L604
documentation:
  - docs/adr/0083-ordered-archival-quotas.md
parent_task_id: TASK-5
priority: high
ordinal: 115000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-5.5 审查中发现同标签重复规则会对同一批记录反复扫描。年龄名额必须只计当轮存活候选，不能吞掉保护项或改变完成证据。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 年龄规则交错、同标签重复、相同时点与保护名额同 Rust 对齐
- [x] #2 不更改缺失完成时刻、显式保护和越界时钟处置，整批校验不短路
- [x] #3 千条相同标签记录和规则的扫描量受输入规模限制，产物与维护集成路径通过
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
按固定上游时间重放相同标签和交错规则，先锁定扫描量、保护项与规则先后反例。对每个匹配标签从最早项推进、维护当前存活名额；完成规则在逐个验证后按标签合并截止时刻。比对实际 Rust 批次与旧版结果，记录 ADR，跑双端、全仓验证和 High 复审。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
旧版 1,024 行和两类各 1,024 条规则的压力测试先红，指定 ID 集合检查由 2,097,152 降至 1,024。固定 Rust 1/4 线程一致，新增 114 条中归档 70 条，复核原版 50 组、15 组诊断和 512 批 24,576 条。另做基线差分 4,096 批 73,570 行，零偏差。独立 High 在 c8f2fbac GO，隔离复核 220 项、4,000 批 38,463 条。Node 26.15 与 Chromium 156 各 30 项、累计各 2,608 项，pnpm peers check 通过，pnpm run verify 13/13、191 文件 4,205 项且无 lint 警告。计数不代表生产端到端耗时。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
保留年龄规则的先后和保护项实际名次，每个标签只消耗一次匹配条目。完成期限先全部校验再聚合。新增固定上游正文 24 组和 UP-142 开销观察 3 组，入口及发布方式不变。
<!-- SECTION:FINAL_SUMMARY:END -->
