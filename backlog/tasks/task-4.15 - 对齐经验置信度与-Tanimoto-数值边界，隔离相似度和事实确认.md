---
id: TASK-4.15
title: 对齐经验置信度与 Tanimoto 数值边界，隔离相似度和事实确认
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T09:41:43Z'
updated_date: '2026-12-26T09:52:52Z'
labels:
  - phase-3
  - experience
  - confidence
  - tanimoto
milestone: m-0
dependencies:
  - TASK-4.14
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/experience.rs#L19-L128
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/experience.rs#L596-L629
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L12337-L12510
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/sdr.rs#L217-L259
documentation:
  - docs/adr/0032-experience-confidence-and-overlap.md
parent_task_id: TASK-4
priority: high
ordinal: 64000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-4.2 的数值切片。核对 experience.rs 所有符号，移植来源、四类断言基准、生成置信上限、等级上限、矛盾非对称和确认阈值。对照原版 capture_experience_in_namespace 的误确认风险；仅提供显式纯计算，不接入写入、队列或维护。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 四类来源及确定性、生成记录置信与层级边界、矛盾非对称以及 Tanimoto 阈值的逐位 Rust 对照通过。
- [x] #2 对上游误确认、域边界和大小写路径分别保留可复验观察。业务反例确保相似度只提供信号且不更改事实，不把诊断计为零偏差。
- [x] #3 记录可用范围、未接入的上游环节、精确源码位置及迁移决策，双端和独立消费通过。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
固定 Rust 双跑比较 f32 原值、相邻位型、四种来源映射、四类确定性、矛盾阻断、等级以及真实 SDR 对照。复现原版高相似度但时间或否定不同、跨域会命中、大小写路径差异。对齐数值而不自动确认为新事实，保留台账和指针，验证事实不变量、双端及隔离消费者。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
核对 doc-1 列出 20 个起点和 29 个附加公开符号。双跑 19 组函数及 10 常量、8 组阈值派生均一致。Node 26、Chromium 156 各通过 38 项，含 10 项独立业务检查。继承矛盾标记反例先红后绿。UP-012 至 UP-015 的 7 条预览和 4 条持久化诊断与旧观察共 25 条，在 64 个进程重复一致。experience.rs 其余职责未移植，保持 partial。

首次 High 审查发现 Schema 输出恢复普通对象，隔离进程复现全局原型 confidence=1 时，未提供置信度的无原型输入被提升到 0.70。只消费解码后的自有字段，并加入临时 ESM 消费者断言。

High 复审 e1beb1f 通过，独立复现 64 进程、1/4 线程 Rust、448 项正常组合、52 项非法值与 7 项错域检查。Node 与真实 Chromium 均通过 38 项及既有 548 项回归。peers check 干净，verify 13/13、81 文件 1436 项，无 lint、类型或格式问题。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
完成 19 组真实 Rust 函数结果与 10 个常量零偏差，另验 8 个派生阈值与 10 个业务反例。ADR 0032 将文本重合度与事实确认分离，UP-012 至 UP-015 记录原版预览误判、跨域、大小写与冻结策略写入风险。未引入写入或队列。
<!-- SECTION:FINAL_SUMMARY:END -->
