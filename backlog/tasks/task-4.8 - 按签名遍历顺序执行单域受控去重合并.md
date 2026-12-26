---
id: TASK-4.8
title: 按签名遍历顺序执行单域受控去重合并
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T07:08:14Z'
updated_date: '2026-12-26T07:19:03Z'
labels:
  - phase-3
  - consolidation
  - graph
milestone: m-0
dependencies:
  - TASK-3.20
  - TASK-3.21
  - TASK-4.5
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/consolidation.rs#L12-L190
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/ngram.rs#L211-L236
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L269-L280
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/graph.rs#L296-L405
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/ingress.rs#L88-L96
documentation:
  - docs/adr/0027-controlled-consolidation.md
parent_task_id: TASK-4
priority: high
ordinal: 57000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
补齐 TASK-4.1 的 consolidation.rs。依托单域维护图，在调用方显式触发时评估全部 MinHash 高相似对，按 Rust 防错规则保留原始信息并逐对提交。继续沿用 ADR 0022 的公开近似对展示顺序及 ADR 0023 的原子图帧。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 固定候选顺序下，对齐 0.85 与 0.5 常量、检查数、合并数、被删除 ID 顺序、记录与派生索引。展示顺序与执行顺序互不混用。
- [x] #2 显式冲突、Refuted 保护、逐词小写后的集合等价、原始来源优先级、当前 f32 重要性及平票均经 Rust 反例核验。
- [x] #3 整批串行，逐帧提交。单帧存储失败不发布、不标记移除，后续仍可处理。禁止混域，保持旧快照、显式图操作及纯 ES2023 契约。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先对照 Rust 原版 consolidate 与真实日志重放，记录同一签名表的候选次序，覆盖正反平票顺序、来源等级、浮点、显式矛盾、伤疤、Unicode 信息丢失与失败重试。TS 共用现有签名、词法、重要性和单帧提交，在单域授权图上增加显式调用。按最新状态逐对复查，不加后台调度或第三方依赖。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
通过固定提交 739081e6 的实际签名遍历次序复现双向平票与级联。Rust 1/4 线程原始输出一致，30 组、35 个候选、20 个合并帧，逐帧 CRC、重放及 CognitiveStore 重开核准。Node 26 与 Chromium 156 对齐新增样本及 241 组相关回归。阈值边界 108 票不入选、109 票入选，标识符、否定、双伤疤与无权重冲突不误合并。TS 另测局部失败可继续、同批次互斥、中断只保留已提交帧、计数溢出拒绝。隔离消费与文档示例实跑通过。pnpm peers check 正常，verify 13/13、947 项通过。

独立 High 首审发现 catchTag 吞掉 StorageError 与清理中断的复合失败。修复前首笔失败仍触发 z 和 a 两笔后续删除。改为仅从纯存储错误恢复，保留完整原因与已提交前缀，双端重放通过。另补查两次写入失败的顺序。High 对首帧及中间帧的 6 类复合失败复核后转为 Go。最终聚焦测试 311 项、verify 13/13、949 项测试。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
单域维护图可显式受控合并。原始签名次序决定平票，信息、冲突和伤疤保护逐对核验。30 组 Rust 原始样本逐帧及索引零偏差。需宿主授权和原子日志，未启用在线自动合并或软合并。
<!-- SECTION:FINAL_SUMMARY:END -->
