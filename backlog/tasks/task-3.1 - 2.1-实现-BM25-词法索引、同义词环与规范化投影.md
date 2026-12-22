---
id: TASK-3.1
title: 2.1 实现 BM25 词法索引、同义词环与规范化投影
status: To Do
assignee: []
created_date: '2026-12-19T21:27:54Z'
labels:
  - phase-2
  - bm25
  - lexical
milestone: m-0
dependencies:
  - TASK-2.5
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/lexical.rs#L22
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/synonym.rs#L12
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/canonical.rs#L27
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
parent_task_id: TASK-3
priority: high
ordinal: 12000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
对照 lexical.rs:L22-L304、synonym.rs:L12-L162、canonical.rs:L27-L366 实现 Algorithm Context 词法子模块：确定性分词、去重排序查询词累加（k1=1.2, b=0.75）、local_stats 命名空间统计及 tie_key 平局排序。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 BM25 IDF 与词频长度归一化公式与 lexical.rs 完全一致
- [ ] #2 查询词先去重并按字典序排序后累加，消除浮点顺序漂移
- [ ] #3 支持 namespace 隔离与 local_stats 模式，平局按 tie_key 升序 -> id 升序
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 补充单元测试与 Golden Fixture 对拍
<!-- DOD:END -->
