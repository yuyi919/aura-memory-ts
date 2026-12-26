---
id: TASK-4.2
title: 3.2 实现零 LLM 显著性评分与规则型 Claim 确定性分类 Layer
status: In Progress
assignee:
  - '@codex'
created_date: '2026-12-19T21:27:56Z'
updated_date: '2026-12-26T09:38:48Z'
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
- [x] #1 SalienceScorer Psi 值域严格 clamped 至 [0, 10] 并支持自定义权重
- [x] #2 默认规则分类器符合 LLM Context 契约且支持多语言 Unicode 词边界
- [ ] #3 experience.rs 置信度上下界与确认 Tanimoto 阈值常量完整对齐
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 补充多语言词边界测试、香农熵边界测试与可替换 Mock LLM Layer 测试
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
按依赖拆成显著性、规则确定性和经验阈值三个可独立交付的切片。先核实原版用途和高层公式，再分别实现原语对照与正确性验收。分类器保持可注入，最后核对整个任务。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
TASK-4.13 完成显著性部分。无上下文公式和正值共鸣严格对照；已知零值按几何平均修正，见 ADR 0030。后续继续分类 Layer 和经验阈值。

TASK-4.13 在扩大独立复核时发现 n=86 幂运算误差，撤回评分项验收。

TASK-4.13 按 UP-010 修正 FMA 后复核通过，恢复显著性项验收。保留 TASK-4.2 进行中，等待分类 Layer 与经验阈值。

TASK-4.14 已完成 LLM 单轴显式分类、英语与乌克兰语整词规则、Unicode 18 边界和 Mock 替换。242 + 16 组 Rust 对照及 8 项业务测试双端通过，保留 UP-011 的 5 个上游真实写入观察。显著性和分类满足 DoD。下项核验 experience.rs 数值边界。
<!-- SECTION:NOTES:END -->
