---
id: TASK-5.50
title: 限制维护去重开销并精确保留 MinHash 候选数和合并顺序
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T22:05:58Z'
updated_date: '2026-12-26T22:18:37Z'
labels:
  - phase-4
  - maintenance
  - consolidation
milestone: m-0
dependencies:
  - TASK-5.41
  - TASK-5.42
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/ngram.rs#L211-L238
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/consolidation.rs#L29-L151
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L531-L555
documentation:
  - docs/adr/0081-bounded-maintenance-pairs.md
parent_task_id: TASK-5
priority: high
ordinal: 113000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-5.5 预审实测 2,048 条相同正文会先物化 2,096,128 对，每次成功合并还要遍历全部记录。保持安全判定、候选数及输出顺序，避免稀疏和高重复数据在维护路径上全对展开。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 压缩与筛选后 checked 和真实 Rust 相似对数逐组相同，保留空签名、归一化及阈值边界
- [x] #2 安全条件、顺序、幸存者动态、保护项和错误行为不退化，旧 API 和兼容路径保持不变
- [x] #3 千条重复与稀疏数据不再展开所有记录对，超预算时显式失败且无部分输出
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先用固定上游真实 NGramIndex 复算相似对并保留原始开销证据，锁定保护字段、交错顺序与稠密边界。压缩相同签名并按 128 位上的精确错位上限分组筛选，守住完整 checked 和确定性。只在通过既有安全条件的同正文等价组内顺序合并，限制极端不同签名的工作量，不能静默跳过。复跑现有对照及业务反例，记录 ADR，双端和独立 High 核验。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
旧版两项访问量断言失败。Rust 1/4 线程 33 组零偏差，UP-140 保留 3 组原始开销，1,024 至 8,192 条另外 4 档计数相同。临时 1,024 轮差分、206,078 个候选、14,400 次合并完整结果一致。首次 High 发现继承 toJSON 可读写实际标签诱发误合并，先锁两例，改用标量长度编码。3da1bac1 独立 High 复审 GO，另验 480 项和 320 轮差分。4,096 条重叠压力在两入口均明确拒绝，输入不变。浏览器汇总一度与共享包重建重叠，错开后 Node 及 Chromium 各 2,545 项通过。peers 与 verify 13/13，189 文件 4,142 项。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
按签名重数和有序前缀精确计算同域候选数，按原顺序只处理可安全合并的孤立副本。高重叠超预算整批失败。未变更公开配对和显式 compat。
<!-- SECTION:FINAL_SUMMARY:END -->
