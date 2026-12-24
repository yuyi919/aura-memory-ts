---
id: TASK-3.13
title: 区分只读业务回溯和系统时点召回
status: Done
assignee:
  - '@codex'
created_date: '2026-12-24T19:21:31Z'
updated_date: '2026-12-24T19:45:02Z'
labels:
  - phase-2
  - recall
  - temporal
milestone: m-0
dependencies:
  - TASK-3.12
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L3050-L3166
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall_service.rs#L302-L319
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L857-L899
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L286-L356
documentation:
  - docs/adr/0016-temporal-recall.md
parent_task_id: TASK-3
priority: high
type: feature
ordinal: 44000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
拆自 TASK-3.4 AC4。为内存切片增加显式历史查询，使用注入时钟记录成功写入的系统时间。业务时点查询保持只读，系统时点查询执行双重截断并对前十命中激活和强化。沿用现有三轴和包目录，不改旧客户端、持久化或外部写入字段。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 实跑固定 Rust 对照 recall_as_of 和 recall_at，严格核对半开有效区间、系统写入边界、可见集合、排名与激活次数，覆盖错误输入和跨域同 ID。
- [x] #2 按 Rust 校验前十命中激活和共召回边权，确保业务历史读、胶囊、失败或空结果无持久状态变化。
- [x] #3 使用 InMemoryStorage、DefaultNoopLlmLayer、注入 Effect Clock 验证公开查询、成功写入时间、重试和实例隔离。保留默认行为与已有下推接口。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 记录 ADR、可复现样本与限制，完成本地 verify、隔离产物验证和独立 High 复核。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
基线 4f7a1e7。先以真实 Aura、record 和 recall 固定时态读、激活及共召回的分支。保留单模块 Forma 和三轴，通过可选的内存装配与独立入口支持系统读，避免任意存储在没有写入时间时伪装成支持系统截断。比较上游索引统计范围与业务可见结果，按需在显式历史层对齐。复核双端、隔离产物、旧回归及独立 High。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
固定上游 739081e6 的 temporal 和 activation 两份生成器双跑逐字节相同。7 组历史读、7 组激活共 32 步查询、53 条命中、6 个时间错误、29 条状态变化及 115 个边权，Node 26 与 Chromium 156 严格相等。修正只按可见集统计导致的排名偏差。High 发现半写入、取值器重读、取消窗口和异步时钟过早采样，已锁反例并复核通过。同步发布是提交点，直接调用在提交后中断不会回滚。未提供会话、审计、历史持久化或跨时点版本快照。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
增加显式内存时态 Layer、只读业务查询、系统截止与前十激活。pnpm peers check、verify 13/13、321 项测试、隔离 ESM 和浏览器验证均通过。另复测 242 次旧双端对照，三路 17/21 首位直答。
<!-- SECTION:FINAL_SUMMARY:END -->
