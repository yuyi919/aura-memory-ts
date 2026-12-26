---
id: TASK-4.16
title: 以证据生效时间打分信念假设，逐位核对衰减和稳定 ID
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T09:55:34Z'
updated_date: '2026-12-26T10:10:28Z'
labels:
  - phase-3
  - belief
  - hypothesis
  - recency
milestone: m-0
dependencies:
  - TASK-4.2
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L40-L50
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L209-L329
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L2204-L2209
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L2326-L2340
documentation:
  - docs/adr/0033-hypothesis-scoring.md
  - docs/references/upstream-issues.md
parent_task_id: TASK-4
priority: high
ordinal: 65000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-4.3 首个可执行切片。按固定上游 Hypothesis::from_records 以 valid_from 或 created_at 为时间锚，移植数值评分和确定性 ID。只读单个已授权假设，保护域、时效与来源边界，后续单独交付二染色和群组裁决。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 固定 Rust 样本的确定性 ID、权重、方差、一致性、时效、冲突惩罚与最终得分逐位一致，保留中点反例。
- [x] #2 严格取 valid_from ?? created_at，改变最后激活时间不会抬分。拒绝域不一致、非法记录与重复身份。
- [x] #3 不接入写入或自动分组，明确调用范围、时间单位、数学参考和实际验证边界，具备独立消费者示例。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
固定参考时钟，双跑上游原函数，审查最后激活、负零、秒精度、极值、方差和证据顺序。针对 f64 exp 到 f32 的中点，先锁定 V8 与 Rust 反例，再对照参考数学库，保持纯 ES2023。防止 NUL 拼接 ID 歧义、跨域或过期证据参与。双端及独立 High 复核。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
固定 Rust 1.100.1，1/4 线程双跑 26 组共 87 条，另保留 UP-016 至 018 五项诊断。64 个进程两种分数。3,175,116 个指数及 285,212,672 个对数输入对齐。High 首审发现动态 length 会绕过非空检查，另建议保护同一记录 getter 删除到期字段。均先复现，捕获字段并校验数组长度，复审 291092e Go。Node 26 和 Chromium 156 各 34 项，pnpm peers check 无问题，verify 13/13，83 个文件 1470 项。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
scoreHypothesis 按生效时间、单精度分步计算及固定原型序返回只读假设。拒绝无效快照和含 NUL 的键，不自动聚类或写回。TASK-4.3 继续矛盾分区和波动率。
<!-- SECTION:FINAL_SUMMARY:END -->
