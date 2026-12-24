---
id: TASK-3.11
title: 对齐 RRF 后的两跳图扩散与三跳因果追溯
status: Done
assignee:
  - '@codex'
created_date: '2026-12-24T18:55:33Z'
updated_date: '2026-12-24T19:04:24Z'
labels:
  - phase-2
  - recall
  - graph
milestone: m-0
dependencies:
  - TASK-3.10
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L404-L601
documentation:
  - docs/adr/0014-recall-expansion.md
parent_task_id: TASK-3
priority: high
type: feature
ordinal: 42000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
拆自 TASK-3.4 AC2。在既有多路召回中显式启用可信连接快照，沿用可见集、Algorithm 与 Storage.search 约定。只对齐 RRF 强度过滤与图、因果扩散，暂不推断新连接或改数据库结构。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 用固定 Rust 739081e6 输出逐项比对 RRF、graph_walk 和 causal_walk 的 ID、顺序及 f32 分数，覆盖 0.05 边界、同跳取最优、全局 30 个新点、因果三跳与遇已命中停止。
- [x] #2 可见集合、最小强度、命名空间同 ID 与图快照隔离，过期、弱节点和其他域均不能成为中继。未启用时与原有排序一致，主存储下推优先。
- [x] #3 公开 Layer 验证写入、召回和胶囊路径，覆盖有无向量的组合，确保最终结果不超过请求上限。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 记录 ADR、可复现样本及限制，本地 verify、隔离产物验证和独立 High 复核均通过。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
基线 d83e6ed。先锁定 Rust 逐跳中间顺序，验证后到的同跳更优路径与先到的因果链胜出。保留现有服务签名，由宿主为显式多路 Layer 装配分域只读图。在可见集内先对 RRF 排名按记录强度过滤并截断，图扩散后才追溯因果，最终按相关度限额。核查默认、越界与跨域行为，做双端对照、High 复核和 PR 双平台验证。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
按原始名次计算后过滤强度，先截断的反例会挤掉合法命中。双跑固定提交输出一致，9 组直接遍历和 16 组组合检索共 355 个阶段结果，Node 26 与 Chromium 156 严格一致。两轮 High 独立复核无阻塞，补充隔离包的图胶囊断言。pnpm peers check、verify 13/13、184 项测试通过，原 40 条记忆与 21 条查询的无图基线保持 17/21 首位直答。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
通过 makeMultiSignalAlgorithm 或 withEmbeddings 提供可信节点快照，在同域可见集按 RRF、两跳关联、三跳因果和单位信任下的强度排序召回。未更改存储格式和默认检索。快照更新需重新装配，未实现自动连边与动态信任。
<!-- SECTION:FINAL_SUMMARY:END -->
