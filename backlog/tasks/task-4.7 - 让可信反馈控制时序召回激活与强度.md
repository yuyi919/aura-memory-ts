---
id: TASK-4.7
title: 让可信反馈控制时序召回激活与强度
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T06:56:50Z'
updated_date: '2026-12-26T07:05:21Z'
labels:
  - phase-3
  - feedback
  - activation
milestone: m-0
dependencies:
  - TASK-3.5
  - TASK-4.6
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L11081-L11153
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L327-L356
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L857-L899
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L3049-L3163
documentation:
  - docs/adr/0026-temporal-feedback.md
parent_task_id: TASK-4
priority: high
ordinal: 56000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
承接 TASK-4.1 的负反馈门槛，在已有内存时序 Layer 增设可独立消费的反馈能力。使用原始 Aura::feedback、feedback_stats 和真实 recall_at 路径验证正负反馈、统计和后续激活，保持原有记忆、存储和检索契约。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 反馈按域与 ID 隔离。缺失记录返回 false 或空统计，已有记录初始计数为零，正负反馈计数、Unix 秒三位时间和 f32 夹取符合上游。
- [x] #2 负反馈占优禁用激活加分，平票恢复。次数、EMA、时钟和成对强化继续推进，反馈会影响下一次过滤和排序，历史只读查询不激活。
- [x] #3 非法输入和坏时钟不修改任何行。并发串行提交、快照隔离、默认与既有服务边界经验证。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先审计固定上游对有用、无用、缺失和时钟的语义，在隔离归档生成可重放真值。用单精度减法跌破 0.1 门槛、负反馈后共召回、平票恢复和坏时钟锁定反例，再接入独立 Forma 服务、内存实现与公开组合函数。核对隔离消费和双端行为，不引入持久化、元数据导入或新依赖。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
固定 739081e6 的 store_temporal、update、feedback、feedback_stats 和两类历史查询，六组 36 步双跑原始输出逐字节相同。16 次正负反馈、14 次 recall_at、6 次 recall_as_of 逐项对齐。Node 26 与 Chromium 156 通过新样本和 283 组相关回归。0.25 扣减至 0.09999999403953552，62.5 ms 记 0.062。额外以 rustc -C overflow-checks=off 验证 50 种计数及 30003 个舍入点。隔离消费测试的局部变量 stats 与会话统计重名，改为 feedbackStats 并校正反例导入后通过。示例实跑 true 1 和 -1。pnpm peers check 正常，verify 13/13 与 908 项通过。

独立 High 通过，额外核验 50 组调度预算。按非阻断建议强化隔离产物的命中 ID 与激活次数断言，并补测拒绝普通写入携带伪造计数。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
时序 Layer 支持可信反馈，正负票影响强度和后续排序，负反馈占优时仍更新次数、EMA 及成对强化，平票恢复。原始 Rust 6 组 36 步与双端逐字段一致。既有存储接口不变，未实现历史元数据导入与持久化反馈。
<!-- SECTION:FINAL_SUMMARY:END -->
