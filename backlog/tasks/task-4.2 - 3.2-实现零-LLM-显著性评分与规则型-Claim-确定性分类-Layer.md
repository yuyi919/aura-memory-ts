---
id: TASK-4.2
title: 3.2 实现零 LLM 显著性评分与规则型 Claim 确定性分类 Layer
status: To Do
assignee: []
created_date: '2026-12-19T21:27:56Z'
labels:
  - phase-3
  - salience
  - certainty
  - llm-context
milestone: m-0
dependencies:
  - TASK-3.5
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/salience.rs#L17
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/certainty.rs#L21
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/experience.rs#L21
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
parent_task_id: TASK-4
priority: medium
ordinal: 19000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
对照 salience.rs:L17-L379、certainty.rs:L21-L361、experience.rs:L21-L1001 实现正则强度 I + 归一化词熵 S + 跨上下文共鸣 R 的 Psi 打分，以及作为 LLM Context 默认回退的规则分类器（Asserted/Hedged/Speculative/Hearsay），用 Unicode 属性转义替代 JS \b。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 SalienceScorer Psi 值域严格 clamped 至 [0, 10] 并支持自定义权重
- [ ] #2 默认规则分类器符合 LLM Context 契约且支持多语言 Unicode 词边界
- [ ] #3 experience.rs 置信度上下界与确认 Tanimoto 阈值常量完整对齐
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 补充多语言词边界测试、香农熵边界测试与可替换 Mock LLM Layer 测试
<!-- DOD:END -->
