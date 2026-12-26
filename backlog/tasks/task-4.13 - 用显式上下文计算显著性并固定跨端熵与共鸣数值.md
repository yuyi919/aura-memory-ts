---
id: TASK-4.13
title: 用显式上下文计算显著性并固定跨端熵与共鸣数值
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T09:00:25Z'
updated_date: '2026-12-26T09:21:57Z'
labels:
  - phase-3
  - salience
  - entropy
milestone: m-0
dependencies:
  - TASK-4.1
  - TASK-4.12
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/salience.rs#L17-L293
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/memory.rs#L505-L520
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/memory.rs#L764-L775
documentation:
  - docs/adr/0030-contextual-salience.md
  - docs/references/upstream-issues.md
parent_task_id: TASK-4
priority: high
ordinal: 62000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-4.2 的首个切片。原版 score_text 与无上下文 Psi 逐项比对。对照 salience.rs 的注释、调用点和完整公式，区分无相似度与真实的零相似度，单独记录已确认的占位行为和修正。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 score_text、I、S、无上下文 Psi、安全词与正值几何平均在固定顺序下逐项对齐 Rust，涵盖 f32 末位及 Unicode 词边界。
- [x] #2 显式上下文真实进入 Psi，空上下文和已知 0 分开，支持自定义有限权重与 [0, 10] 限幅，非法输入拒绝，不主动改动记录。
- [x] #3 UP-008、UP-009 和 ADR 记录原版观察、分层验收与公式修正依据，保留 Rust 原始观察，不提供错误行为分支。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
固定 Rust 源码和词频次序，重放 f32 末位、Unicode 边界、默认和自定义权重。先红灯锁住零共鸣与上下文反例，再实现纯 TS 评分、独立事实不变量及台账。验证 Node 与浏览器，不改变写入或召回。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Node 26.15.0 和 Chromium 156 的 81 组 Rust 对照零偏差，另保留 5 组原版观察。固定 1 与 4 线程输出一致；上游私有模块和字符表未改动原算法。Linux x86-64 glibc 2.41 全正有限 f32 log2f 穷举及 23,422,443 组 powf 抽样通过。

将 x=f32::from_bits(0x1fc17ed9) 后接 85 个 1，Rust 参考为 0x3f1991bd，现有 TS 为 0x3f1991be。先加真实固定样本，再按 glibc 2.41 x86-64 的融合乘加复现，并重做全部门禁。

原版 x86-64 glibc 2.41 FMA 路径与禁用 FMA 的 86 项反例已双跑，分别为 0x3f1991bd 和 0x3f1991be。加入第 82 组样本与 131,327 组邻域对照。复审修正后 0x3f1991bd 与两位小数总分均通过。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
无上下文 Ψ、快速评分与正值共鸣严格比对，词熵按首次出现次序。显式上下文使用修正的几何平均。保留负零，幂计算精确模拟参考 FMA。Node 与 Chromium 82 组对照及 6 项业务安全测试通过，另保留 5 组观察。pnpm peers check、verify 13/13、1132 项测试及独立 High 复审通过。
<!-- SECTION:FINAL_SUMMARY:END -->
