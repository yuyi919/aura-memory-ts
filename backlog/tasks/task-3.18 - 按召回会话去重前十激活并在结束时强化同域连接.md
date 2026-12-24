---
id: TASK-3.18
title: 按召回会话去重前十激活并在结束时强化同域连接
status: Done
assignee:
  - '@codex'
created_date: '2026-12-24T20:32:21Z'
updated_date: '2026-12-24T21:17:41Z'
labels:
  - phase-2
  - recall
  - graph
milestone: m-0
dependencies:
  - TASK-3.16
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/graph.rs#L14-L159
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L857-L899
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall_service.rs#L201-L213
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L5702-L5707
documentation:
  - docs/adr/0020-recall-sessions.md
parent_task_id: TASK-3
priority: high
type: feature
ordinal: 49000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
承接 TASK-3.4 的 graph.rs 会话能力。让时态内存显式选择参与会话的查询，按固定上游追踪前十激活，在结束或明确清理超时会话时按域加强连接。保留已有无会话语义和只读回看，不引入计时器、持久化或删除合并操作。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 固定 Rust 原始程序回放去重、多轮跟踪、空会话和缺失会话、跨域防线、按 f32 逐步强化、已有类型保留与会话清理。
- [x] #2 显式会话只追踪每页原始前十的激活记录。普通查询、只读回看及失败不污染会话。按命名空间和 ID 区分同名记录，结束一次即消费。
- [x] #3 验证 1800 秒严格时间边界、异步中断与并发提交，重放真实会话前后召回、跨端与隔离产物，记录 HashSet 顺序约束。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 记录 ADR、可复现样本与限制，完成本地 verify、隔离产物验证和独立 High 复核。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
导出 SessionTracker 与公开召回、结束的真实结果。独立查明空命中是否跟踪、非对称初始权重的 HashSet 任意遍历、终止统计与时间边界。复用 Effect 时钟、时态内存与现有激活提交点，实现可选的显式会话。核验 Rust、浏览器、隔离产物、verify 及独立 High。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
对固定 739081e6 的跟踪器、公开会话、固定时钟和真实过期分别重放 18、3、27、1 组，新增 49 组。Node 26.15.0、Chromium 156 逐项通过，另复测 610 组。High 发现精确 1800000ms 的秒差上舍，Rust 复核 9 个起点中有 2 个清理。按标准库整秒加余数换算，修正 6 条时间戳末位。真实时钟双进程各等待 1801 秒，原始输出逐字节相同。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
增加时态实例内的显式召回会话与主动过期清理。只在激活提交点记录原始前十，结束时同域强化一次，已有类型保留。来源重排、空命中刷新、缺失会话、并发结束及提交前中断均有反例。见 ADR 0020。pnpm peers check、pnpm run verify 13/13、722 项及独立 High 复核通过。没有图持久化、删除或合并，graph.rs 保持部分。
<!-- SECTION:FINAL_SUMMARY:END -->
