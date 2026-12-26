---
id: TASK-5.2
title: 4.2 实现时间窗口因果模式挖掘、拓扑图与邻域足迹
status: Done
assignee:
  - '@codex'
created_date: '2026-12-19T21:27:57Z'
updated_date: '2026-12-26T13:52:54Z'
labels:
  - phase-4
  - causal
  - topology
milestone: m-0
dependencies:
  - TASK-4.4
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L63
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/topology.rs#L53
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/neighbor_mass.rs#L47
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
  - docs/adr/0043-neighbor-mass.md
  - docs/adr/0044-ordered-topology.md
  - docs/adr/0049-causal-discovery.md
parent_task_id: TASK-5
priority: medium
ordinal: 24000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
对照 causal.rs:L63-L2337、topology.rs:L53-L884、neighbor_mass.rs:L47-L276 实现 7 天窗口 / 24 小时分桶统计、反事实比例门控（<=0.50）、causal_strength 权重（0.35/0.30/0.20/0.15）与 Precedes/Causes/Enables/Refutes 分类。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 严格限定同命名空间内因果挖掘，MAX_EDGES_PER_NAMESPACE=5000 与 MAX_TEMPORAL_SUCCESSORS_PER_RECORD=16 生效
- [x] #2 support < 2 或反事实比例超限时正确降级或拒绝
- [x] #3 topology 边权上限与 neighbor_mass 位图重叠计算结果与原逻辑一致
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 补充因果提升度与反事实拦截测试用例
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先用 TASK-5.13 验证确定性节点 ID、512 位邻域足迹及饱和边界。后续独立对照拓扑边变更和精确集合相似度、因果候选及时间配额、因果强度与反例门控。每片保留 Rust 真值与产品不变量，单独运行完整验证和审查。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
TASK-5.13 和 TASK-5.14 完成有界边权与邻域计算，明确区分精确集合和近似足迹。继续补结构化极性、因果证据门控与窗口挖掘。宿主磁盘持久化仍未交付。

TASK-5.16 独立完成模式晋级与拦截。严格执行最少两条支持，竞争结果占比超过一半时不得晋级。保留原版单位差异、单链升格和极性持平的实测，见 ADR 0046。仍需基于真实记录计算强度、时间窗口和全域预算，之后再验收完整发现路径。

TASK-5.17 至 TASK-5.19 完成真实边评分、5,000 条合计上限和每源 16 后继、自动同域分组与竞争。原版公开发现 25 组对照，含不同原因均稳定、同因则均被反事实拦截。另有 322 条记录的饱和输入和组内自环预算。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
同域时间窗口、提升度、反事实门控、拓扑和邻域足迹的验收项均已完成。人工失效、来源删除在接入策略前另行验证，宿主持久化尚未实现，causal.rs 保持 partial/temp。
<!-- SECTION:FINAL_SUMMARY:END -->
