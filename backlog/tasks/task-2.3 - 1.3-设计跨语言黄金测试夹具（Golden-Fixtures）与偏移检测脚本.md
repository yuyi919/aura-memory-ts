---
id: TASK-2.3
title: 1.3 设计跨语言黄金测试夹具（Golden Fixtures）与偏移检测脚本
status: To Do
assignee: []
created_date: '2026-12-19T21:27:54Z'
updated_date: '2026-12-24T12:57:42Z'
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
按 decision-2、ADR 0005 与 docs/REWRITE_STANDARDS.md 统一 `fixtures/golden/phase-<N>/<module>.json`。为 BM25、MinHash、SDR、RRF、Trust Recency、Belief 二分图、Causal、Policy、ContextCapsule 定义 JSON 输入及期望输出规范。在 Phase 1 用已移植的模型验证对照流程和源码锚点覆盖，后续任务按实现补齐各模块数据。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 定义覆盖 Phase 2-5 核心算法的 Golden Fixture JSON Schema
- [ ] #2 使用 `// @aura-source src/<file>.rs:L<start>-L<end>`。脚本自动核验固定提交、文件及闭区间，覆盖移植模块、函数（含未导出辅助函数）、方法、导出类型、常量和适配器。生成内容由手写门面映射并核对规格。
- [ ] #3 反例能拦截 SHA 不匹配、虚构文件、倒序或越界行号、export type 漏标、仅标模块却漏标移植的内部函数。已有移植目标时不得空扫通过。
- [ ] #4 固定 Rust 输出有可复现的生成命令，至少一个真实正例和一个错误结果反例。保留原始期望，区分已复核的差异、未知偏移及不变量失败。锚点与夹具验证接入 pnpm run verify。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 运行示例夹具测试与锚点校验脚本均通过
<!-- DOD:END -->
