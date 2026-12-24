---
id: TASK-3.21
title: 复现同域图删除与合并前后的引用、索引和失败回滚
status: Done
assignee:
  - '@codex'
created_date: '2026-12-24T21:12:15Z'
updated_date: '2026-12-24T21:32:15Z'
labels:
  - phase-2
  - recall
  - graph
milestone: m-0
dependencies:
  - TASK-3.16
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/graph.rs#L228-L405
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/cognitive_store.rs#L394-L452
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L35-L98
documentation:
  - docs/adr/0023-graph-mutations.md
parent_task_id: TASK-3
priority: high
type: feature
ordinal: 52000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
完成 TASK-3.4 的图生命周期规则。由宿主显式指定单域快照及删除或合并目标，核对幸存记录、入边、类型、因果父、标签和离线索引变化。提供可供召回复查的纯内存结果与待提交操作，避免擅自改写线上数据和公开 Storage。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 直接使用固定上游 graph 与 CognitiveStore，验证删除、合并、关闭失败、缺失记录、50 条连接限制和真实重开结果。
- [x] #2 纯 TS 对照幸存者级别、f32 强度、激活、标签、原文来源、关系方向、入边和因果清理。单域严格校验，保留失败前状态。
- [x] #3 验证派生索引和后续召回，记录持久帧与在线结果不同的边界。拒绝未经授权的跨域变更，不修改现有 Layer 和存储契约。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 记录 ADR、可复现样本与限制，完成本地 verify、隔离产物验证和独立 High 复核。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先从 739081e6 导出真实成功及关闭存储负例，区分在线索引与日志重开。用显式授权快照构建可审阅的内存结果，只有成功才能使用新图，不引入宿主 I/O。核查上下游契约、Rust、Node、浏览器、隔离包和独立 High。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Rust 739081e6 在真实临时 CognitiveStore 中导出 12 组，双跑和额外 16 次逐字节相同。Node 26.15 与 Chromium 156 回放记录、派生索引、帧内容与重开结果，另复测 699 组。两种操作实际触发关闭错误。补测失败重试、提交中断、篡改、满槽顺序与召回。先用待删 b 被改成 c 的反例锁定重定向问题，再改为构建操作时捕获 ID。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
makeMaintenanceGraph 对授权单域快照执行显式删除或合并。宿主原子追加成功才同步发布。纯删除只提交标记，直接重放可能保留旧引用。合并会一起保存引用清理，但不重建继承标签的在线倒排。见 ADR 0023。pnpm peers check、verify 13/13、799 项以及独立 High 复核通过。graph.rs 结合 TASK-3.18、3.19 对齐。未接管在线 Storage，宿主仍负责原子性、其他元数据与跨实例并发。
<!-- SECTION:FINAL_SUMMARY:END -->
