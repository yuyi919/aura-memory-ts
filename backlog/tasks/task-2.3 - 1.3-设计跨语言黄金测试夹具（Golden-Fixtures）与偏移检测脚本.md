---
id: TASK-2.3
title: 1.3 设计跨语言黄金测试夹具（Golden Fixtures）与偏移检测脚本
status: To Do
assignee: []
created_date: '2026-12-19T21:27:54Z'
labels:
  - phase-1
  - testing
  - anti-drift
milestone: m-0
dependencies:
  - TASK-2.1
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/experiments/memory_quality_eval/README.md
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
parent_task_id: TASK-2
priority: medium
ordinal: 8000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
建立 tests/fixtures/aura-golden/ 规范，为 BM25、MinHash、SDR、RRF、Trust Recency、Belief 二分图、Causal、Policy、ContextCapsule 定义标准化 JSON 输入/期望输出夹具，并编写 @upstream 锚点覆盖率检查脚本。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 定义覆盖 Phase 2-5 核心算法的 Golden Fixture JSON Schema
- [ ] #2 提供自动化校验脚本检测 TS 源码中的 @upstream 固定行号注释是否指向 pinned SHA
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 运行示例夹具测试与锚点校验脚本均通过
<!-- DOD:END -->
