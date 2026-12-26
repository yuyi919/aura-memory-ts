---
id: TASK-5.6
title: 按域发现概念，阻止已证伪的信念浮现为稳定概念
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T10:59:36Z'
updated_date: '2026-12-26T11:14:08Z'
labels:
  - phase-4
  - concept
  - belief
  - clustering
milestone: m-0
dependencies:
  - TASK-4.4
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L302-L311
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L357-L731
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L735-L832
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L891-L1003
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L1251-L1825
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L168-L206
documentation:
  - docs/adr/0037-scoped-concept-discovery.md
  - docs/references/upstream-issues.md
parent_task_id: TASK-5
priority: high
ordinal: 69000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
沿实际 ConceptEngine::new 的 Standard + CanonicalFeature 路径，按域和语义类型分区。固定原版在外部证伪前后仍展示相同稳定概念的问题，产品只在授权、当前有效的证据上聚类并保留来源。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 合法种子、规范化词项、相似度、分区、概念键、评分分级和来源与固定 Rust 的有序对照逐字段一致。
- [x] #2 同一分区超过 80 时按稳定性、ID 确定性截断，单分区不超过 3160 对，换序与重复引用不改变结论。
- [x] #3 拒绝不在授权域或有效期内的投影，排除证伪、未决、空信念并保留外部尚未确认的状态，不把高分视为事实确认。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
归档固定 Rust 引擎与词项、聚类和抽象评分样本，原版证伪缺口单列。实现单域纯 TS 预览，拒绝错误域和无效证据，先排除证伪和未决，限每个分区 80 条。按 UTF-8 稳定排序、单精度累加与 XXH3 保留确定性。固定阈值、来源与输入顺序无关的反例并记录 ADR。只做发现，不自动写回或重排。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
固定 Rust 双跑 31 组发现、12 组词项共 43 组零偏差。UP-026 四组观察中证伪两条后仍展示 0.8980079889297485 的稳定概念，UP-027 两簇同键 64 次均被覆盖，东侧 30 次、西侧 34 次。产品拒绝隐式覆盖和越界投影，证伪不消耗种子，未确认标记随来源返回。High 发现 getter 删除隐藏有效期，概念、假设、检查三条路径各自先复现再修复，复审 Go。Node 26/Chromium 156 各通过 43 项概念与 159 项信念检查。pnpm peers check、verify 13/13、93 文件 1,642 项通过。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
同域标准路径已覆盖规范词项、标签限制、80 个分区种子上限、SDR 凝聚度与评分等级。仅提供只读发现。展示限额和语义辅助仍由 TASK-5.1 跟进。
<!-- SECTION:FINAL_SUMMARY:END -->
