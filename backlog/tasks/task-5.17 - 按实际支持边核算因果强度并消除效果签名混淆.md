---
id: TASK-5.17
title: 按实际支持边核算因果强度并消除效果签名混淆
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T13:11:02Z'
updated_date: '2026-12-26T13:22:31Z'
labels:
  - phase-4
  - causal
  - score
milestone: m-0
dependencies:
  - TASK-5.16
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L42-L50
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1155-L1277
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1405-L1434
documentation:
  - docs/adr/0047-causal-score.md
parent_task_id: TASK-5
priority: high
ordinal: 80000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-5.2 的模式评分切片。保留 Rust 归一化提升度、时间边界、显式方向下限、变异系数、对数和组合的 f32 步骤。原版以端点笛卡尔积代替真实支持边，且标签拼接可能掩盖不同结果。按原始观测修正两种高层问题，不在运行时复刻错误。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 归一化提升度、时间方向下限、稳定性和强度四项权重按原始 f32 实测逐位一致。明确修正的观测独立记账。
- [x] #2 只计入同域、去重的真实支持边，时间一致性不受虚构记录对干扰。拒绝错误时间或重复来源。
- [x] #3 签名稳定且无分隔符碰撞，同一效果的多条支持边不放大结果信号。可复用既有门槛和标签保护。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
固定源码逐行提取 score_pattern 与原始配套函数，公开 discover 复现交错时间和分隔符碰撞。分组输入只接受同域、唯一、有出处的实际边与效果记录。使用确定性次序计算 f32 权重和只读评估，信号按效果 ID 去重。补独立测试、双端、UP、ADR、verify 和 High 审查。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
原始评分 38 组 f32、签名数与信号零偏差，另保留 6 组公开发现观测。UP-044 的六种顺序和两种原始状态在 64 个进程各 256 次发现中全部复现。独立 High 指出的同刻单条显式方向下限已补原始样本并通过复审，12,000 组差分符合规则。双端各 558 项，含本轮 53 项，隔离消费、peers 和 verify 13/13、116 文件 2150 项通过。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
按 ADR 0047 计算原版四项权重、实际支持边时间一致性、唯一效果信号和确定性 f32 稳定度，区分标签与正文签名。接口为只读同域单组评分。自动抽边、分组、全域预算和失效追踪由 TASK-5.2 继续。
<!-- SECTION:FINAL_SUMMARY:END -->
