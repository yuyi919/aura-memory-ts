---
id: TASK-5.10
title: 提供独立语义同义词扩展，防止重复与自身占用名额
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T11:49:55Z'
updated_date: '2026-12-26T11:57:23Z'
labels:
  - phase-4
  - semantic
  - synonyms
milestone: m-0
dependencies:
  - TASK-5.9
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/synonym.rs#L13-L43
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/synonym.rs#L45-L180
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/synonym.rs#L182-L244
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/synonym.rs#L10-L67
documentation:
  - docs/adr/0040-semantic-synonyms.md
  - docs/references/upstream-issues.md
parent_task_id: TASK-5
priority: high
ordinal: 73000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
交付 TASK-5.1 的 semantic/synonym.rs，保留英文默认词典、按词展开顺序和自定义组。与 Phase 2 的 synonym.rs 词环隔离，不改变既有召回。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 内置全部词和同义词直接邻接顺序逐项对照原版，空词典、双向添加、查询、计数及逐词上限可测。
- [x] #2 同组大小写别名、重复边不占用不同扩展词的配额。保留正常的原词重复，不递归扩大邻域。
- [x] #3 不改动既有词环、默认召回或词法评分。无隐式可变全局词典，构造和读取不会暴露内部引用。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
固定 Rust 公开接口双跑每个默认词、增量组、截断、空表和 Unicode 空白。单独复现重复映射和大小写自映射吞掉名额。使用可重放脚本从固定提交提取原词典，保留 MIT 许可。词序按首次登记，列表遍历固定 UTF-8 顺序。校验独立消费、浏览器、verify 与 High 审查。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
1/4 线程原版公开接口逐字节一致，18 组行为和 316 个词头、818 条有序邻接完整对齐。6 个 UP-033 反例独立保留。Node 与 Chromium 各复测 228 项，verify 13/13，99 文件 1820 项，测试中稀疏数组写法的 lint 告警已清零。独立 High 还核对 99,856 对关系、全部 Unicode 标量和 250 份词典。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
已交付 SemanticSynonyms，去重并排除自身后按首次登记顺序控制名额，旧 MinHash 词环保持不变。UP-033 产品修正按 partial/temp 计。
<!-- SECTION:FINAL_SUMMARY:END -->
