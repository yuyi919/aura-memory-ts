---
id: TASK-5.8
title: 在概念发现和信念检查时固定来源 ID 与标签列表
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T11:28:15Z'
updated_date: '2026-12-26T11:32:25Z'
labels:
  - phase-4
  - concept
  - belief
  - provenance
milestone: m-0
dependencies:
  - TASK-5.7
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L780-L799
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/epistemic_runtime.rs#L297-L339
documentation:
  - docs/adr/0038-scoped-concept-surface.md
parent_task_id: TASK-5
priority: high
ordinal: 71000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-5.7 复审扩查。相邻标量的访问器可换掉同一对象的来源 ID，导致候选丢失证据或不相关信念被当成一簇。修复两处已有入口，复用展示时的列表复制。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 信念判定或置信度 getter 不得重写已给出的概念记录 ID 和标签。
- [x] #2 信念检查按采集的来源建立记录和标签索引，邻接属性不改变分簇。
- [x] #3 不修改常规输入的 Rust 样本结果，不引入新的运行时依赖或改变召回。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先对已有包复现两条记录只剩一条、两个单例变成同簇。用独立业务用例锁定数据列表、字段 getter 与标签。复用 captureFields，核验 Rust 对照、Node 与 Chromium，记录 ADR 0038 的适用范围。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
旧版反例 4 项先失败，读取标签和来源的相邻访问器后，概念来源只剩 b，两个信念共享记录并误成一簇。复用展示列表复制后，保留 a/b 双来源和两个独立单例。Rust 1/4 线程发现、词项、证伪观察和检查原始输出复核通过，Node 和 Chromium 各 232 项，verify 13/13 共 1672 项。独立 High 复审通过。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
已在概念发现和信念检查中固定同一对象的来源 ID 与标签列表。不承诺隔离任意代理、未读项的外部改写，宿主仍需提供同一授权时点的稳定快照。
<!-- SECTION:FINAL_SUMMARY:END -->
