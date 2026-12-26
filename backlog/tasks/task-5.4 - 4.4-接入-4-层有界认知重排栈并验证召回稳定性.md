---
id: TASK-5.4
title: 4.4 接入 4 层有界认知重排栈并验证召回稳定性
status: In Progress
assignee:
  - '@codex'
created_date: '2026-12-19T21:27:58Z'
updated_date: '2026-12-26T21:08:26Z'
labels:
  - phase-4
  - rerank
  - recall
milestone: m-0
dependencies:
  - TASK-5.3
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L29
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
parent_task_id: TASK-5
priority: high
ordinal: 26000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
对照 recall.rs 将 Belief (±5%) -> Concept (±4%) -> Causal (±3%) -> Policy (±2%) 四层重排接入 Algorithm Context 召回管线，严格执行 result_count>=4、top_k<=20、单条位移硬限 ±2 护栏。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 四层乘数与触发条件与 recall.rs 逐项一致
- [ ] #2 任意单条记录经每层重排后的排名偏移绝不超过 ±2 位
- [ ] #3 关闭全部可选重排层时与 Phase 2 基线召回结果 100% 逐项相同
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 补充 ±2 位移护栏属性测试与回归对比测试
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
按 TASK-5.48 先落信念与通用位移保护，保留真实 Rust 超限对照，普通路径逐位核对。再以独立切片核对概念、因果与策略的成员归属、阈值和冲突。最后通过 Algorithm 的可选配置按信任评分后的实际页面顺序串联四层，默认全部关闭，对比现有多路页面、关闭模式及作用域隔离，逐层验证位移与产品修正，不改公开服务签名。
<!-- SECTION:PLAN:END -->
