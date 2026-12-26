---
id: TASK-5.11
title: 保留概念层级的有序遍历并修正多路径深度遗漏
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T11:59:53Z'
updated_date: '2026-12-26T12:11:14Z'
labels:
  - phase-4
  - semantic
  - hierarchy
milestone: m-0
dependencies:
  - TASK-5.10
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/concepts.rs#L24-L138
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/concepts.rs#L140-L264
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/concepts.rs#L267-L326
documentation:
  - docs/adr/0041-bounded-concept-hierarchy.md
  - docs/references/upstream-issues.md
parent_task_id: TASK-5
priority: high
ordinal: 74000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
补齐 semantic/concepts.rs，使用有限深度的双向查询，按原有顺序展开标准概念与自定义链。核验长路径抢先访问造成的短路径漏项和深度边界重复输出。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 固定默认图、链、直接父子、上下展开、关系与计数有可复现的 Rust 真值。
- [x] #2 多路径在深度截断处无重复且不漏掉短路径可达项，环不回收起点，不依赖宿主递归深度。
- [x] #3 保持合法 Unicode、顺序和实例隔离，不改召回或信念聚类。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
从固定源码提取 74 条概念链，调用公开 Rust 默认图和构造图双跑。采用显式栈保留首次发现顺序，按最短路径核验范围。扫描全部 120 个默认词的双向深度及多路径反例，覆盖菱形、多父、环、深链。与聚类和召回隔离。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
上游固定提交 74 条链、120 词头、116 条直接边。1 与 4 线程双跑 13 个标准样本零偏差，另记 7 个异常。全量 1,680 次查询中 1,648 次原样一致，32 次按 UP-034/035 修正重复或漏项。独立 High 复核有序随机图差分与零配额优化通过。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
完成 ConceptHierarchy 和有界双向遍历。512 种三节点有向图与 16,384 节点闭环通过，Node 与浏览器各通过 254 项。默认召回不变，统一查询组合留给后续任务。
<!-- SECTION:FINAL_SUMMARY:END -->
