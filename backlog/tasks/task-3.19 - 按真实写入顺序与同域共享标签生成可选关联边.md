---
id: TASK-3.19
title: 按真实写入顺序与同域共享标签生成可选关联边
status: Done
assignee:
  - '@codex'
created_date: '2026-12-24T20:45:31Z'
updated_date: '2026-12-24T21:21:42Z'
labels:
  - phase-2
  - graph
  - recall
milestone: m-0
dependencies:
  - TASK-3.9
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/graph.rs#L161-L226
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L1934-L1974
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L505-L521
documentation:
  - docs/adr/0021-associative-tags.md
parent_task_id: TASK-3
priority: high
type: feature
ordinal: 50000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
验证 graph.rs 的 auto_connect。写入时先把新记录计入标签集合，再用旧记录总量判断常见标签。保留全实例计数与同域建边约束，作为宿主显式启用的时态内存能力。默认写入、SQLite 和固定结构关系投影均保持原状。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 在固定 Rust 上回放重复标签、零与多标签、f32 权重上限、预存边、候选缺失、跨域防线、常见标签的 19/20 条和恰好半数边界。
- [x] #2 重放真实 store 与只读扩散结果。明确入库边界、50 条出边限制和 HashMap 溢出顺序的不确定性。
- [x] #3 同一 ID 可以跨域，禁止串边。重复写入、无标签和中断不得污染索引。关闭配置后检索与历史行为保持一致。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 记录 ADR、可复现样本与限制，完成本地 verify、隔离产物验证和独立 High 复核。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先导出独立 auto_connect 与公开 Aura::store 的图和召回观测，核定分母、插入顺序、覆盖和上限。另起分支实现可选纯 TS 标签关联，复用时态提交点。保留未启用时的既有行为。回放真实 Rust、双端、隔离产物与双平台工作流，并由独立 High 核验。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
复测固定 739081e6 真实自动关联原语 25 组、真实写入与只读查询 2 组。Node 26 与 Chromium 156 上新 27 组和既有 659 组逐项一致。26 条记录、6 条有向边、6 个查询，直达与扩散分别有 7 和 10 条。独立 High 核对两端权重、模型中断、4 种配置与写入时间。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
按实例统计标签热度，只在同域生成连接。显式开启后，同名边权可被覆盖，对端满时只建立正向边。默认关闭。ADR 0021 记录计数顺序、最后一槽两种 Rust 实测结果、信任边界与复查条件。pnpm peers check、verify 13/13、760 项测试和独立 High 复核通过。图删除、合并和持久化仍待后续验证。
<!-- SECTION:FINAL_SUMMARY:END -->
