---
id: TASK-3.3
title: 2.3 实现 65K-bit SDR 稀疏编码器与倒排位索引
status: Done
assignee:
  - '@codex'
created_date: '2026-12-19T21:27:55Z'
updated_date: '2026-12-24T17:48:39Z'
labels:
  - phase-2
  - sdr
  - tanimoto
milestone: m-0
dependencies:
  - TASK-2.5
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/sdr.rs#L14
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/index.rs#L18
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
parent_task_id: TASK-3
priority: high
ordinal: 14000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
对照 sdr.rs:L14-L817 与 index.rs:L18-L374 实现 Algorithm Context SDR 子模块：Full (65536-bit) / Lite (16384-bit) 双区隔离、quad(20)/tri(2)/bi(1) n-gram 位映射、SplitMix64 密度截断（zone_size/8）与有序 Uint16Array Tanimoto 相似度。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 所有 64 位位旋转与回绕乘法使用 BigInt.asUintN(64, ...) 实现，避免 JS 32 位位运算截断
- [x] #2 超密度上限时按确定性 sample_rank 截断，输出严格递增去重 Uint16Array
- [x] #3 稀疏 Tanimoto 双指针计算结果与 Golden Fixture 完全吻合
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 补充 Full/Lite 模式、区域隔离与密度截断测试
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
用固定 Rust 源码生成 Full/Lite 双区、数字、Unicode、密度截断和倒排查询样本。在独立工作树先锁反例，再以纯 TS 实现编码与内存倒排，独立复核相似度、候选和位序。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
上游 Rust 1.100.1 连跑两遍 cmp 一致，14 组双区编码和 11 组倒排用例逐项一致。稳定排序会将 65/63 错算为 64/64，按同版 Rust 选择稀有位。独立 High 审查复核反例、删除、40 组密度边界和 MIT 许可，建议补的两种小数组排序反例已取 Rust 真值并通过。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
加入 Full/Lite 的 SDR 编码、分区相似度、密度截断与内存倒排。定向 vp test 5 文件 27 项、锚点和 vp check 均通过。覆盖编码 v2 及内存查询，不引入文件索引、快照或持久化。升级 Rust 时需复测同长桶的选择。
<!-- SECTION:FINAL_SUMMARY:END -->
