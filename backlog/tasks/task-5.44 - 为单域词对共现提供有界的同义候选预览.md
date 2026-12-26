---
id: TASK-5.44
title: 为单域词对共现提供有界的同义候选预览
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T20:14:54Z'
updated_date: '2026-12-26T20:26:02Z'
labels:
  - phase-4
  - semantic
  - learner
milestone: m-0
dependencies:
  - TASK-5.3
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic_learner.rs#L11-L87
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/synonym.rs#L17-L110
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L1188
documentation:
  - docs/adr/0074-semantic-learning.md
parent_task_id: TASK-5
priority: high
ordinal: 107000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
按 doc-1 中 semantic_learner.rs 的 SELECTIVE 范围，包装分词后的共现计数、周期和同义词候选。避免单条重复词伪造多次支持，不自动扩词或改写事实。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 常规共现、字节长度、阈值和周期对齐 Rust 真实输出。原版重复词、容量和非确定性记录为独立诊断。
- [x] #2 同一观察的重复及反向词对最多计一次支持，候选保护已知两端，容量阈值与同分顺序可重复。
- [x] #3 只有显式授权域可观察和预览，非法输入不改变状态。预览不修改词环、默认检索、记忆或宿主。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先跑固定 Rust 的常规及问题样本，验证小写后 UTF-8 长度、方向、阈值、注入次数、已知词和周期。以独立单域实例计算有界的预览，按证据和 UTF-8 裁决，另测候选冲突、容量、非法输入与已知两端保护。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
原始 Rust 1、4 线程两份 JSON 重放一致。31 组 67 步零偏差，UP-118 至 UP-121 共 9 组诊断及随机对照另列。Node 与 Chromium 各 52 项、Phase 4 各 2058 项，容量模型对照 3500 步。High 发现宿主数字键可改变小写映射，先复现再修生成器并重建，1,508 个值不变。重查 1,112,064 个 Unicode 标量。3ffa0a1b 独立复审 GO，另验 6750 步。pnpm peers check 与 verify 13/13 无警告，174 文件 3653 项。超限后可能漏选，不主张语义正确性。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
完成单域共现学习候选预览。去除观察内重复，限制容量和组合数，保护词表两端。只有显式确认后方可使用，默认检索不变。
<!-- SECTION:FINAL_SUMMARY:END -->
