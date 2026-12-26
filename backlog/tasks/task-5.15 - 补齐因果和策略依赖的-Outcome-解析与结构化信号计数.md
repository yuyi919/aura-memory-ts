---
id: TASK-5.15
title: 补齐因果和策略依赖的 Outcome 解析与结构化信号计数
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T12:48:36Z'
updated_date: '2026-12-26T12:55:14Z'
labels:
  - phase-4
  - outcome
  - causal
  - policy
milestone: m-0
dependencies:
  - TASK-2.1
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/outcome.rs#L19-L82
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/consequence.rs#L23-L24
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1423-L1438
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L473-L485
documentation:
  - docs/adr/0045-outcome-signals.md
parent_task_id: TASK-5
priority: high
ordinal: 78000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
按 doc-1 中 TASK-2.1 保留范围补齐 outcome.rs。为 TASK-5.2 和 TASK-5.3 提供同一份结构化结果投影，不修改 MemoryRecord 或宿主写入路径。保留元数据的 ASCII 解析和逐项加权计数，不从正文推断极性。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 保留 positive/negative、缺失或无效值中立。去除 Unicode White_Space 后只做 ASCII 小写，结果可供宿主分类器返回。
- [x] #2 精确按原始标签次数和语义类型计权，多记录结果保留正负两侧，不擅自消解或推论。与固定原版样本全量对齐。
- [x] #3 输入采用最小投影，拒绝畸形数据，保留既有记录与宿主边界。无外部依赖。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
原版公开的 Outcome::parse、record_signals、signal_counts 和 OutcomeClassifier 类型双跑。Forma 定义投影、枚举与结果，TS 做纯运算。覆盖未知/冲突、大小写、Unicode 边界、重复标签、语义类型、非法输入和隔离消费。独立 High 复核、双端与完整验证。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
按 ADR 0045 复用结构化计数和 ASCII 标签边界，不扩展写入。公开 Rust API 双跑 33 组一致。Node 26.15 与 Chromium 156 各 432 项，含本轮 39 项。隔离 ESM、声明和 Web 构建通过。peers 无冲突，verify 13/13、111 文件 2024 项，独立 High 通过。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
补齐 outcome.rs 的枚举、元数据键、分类器签名、逐条与批量计数。每个结构化信号保留原始权重，不从正文推断。移植进度 13/26/19，后续 TASK-5.2 另审证据数量和门槛。
<!-- SECTION:FINAL_SUMMARY:END -->
