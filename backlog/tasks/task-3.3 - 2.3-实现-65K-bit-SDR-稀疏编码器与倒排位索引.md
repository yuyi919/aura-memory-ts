---
id: TASK-3.3
title: 2.3 实现 65K-bit SDR 稀疏编码器与倒排位索引
status: To Do
assignee: []
created_date: '2026-12-19T21:27:55Z'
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
- [ ] #1 所有 64 位位旋转与回绕乘法使用 BigInt.asUintN(64, ...) 实现，避免 JS 32 位位运算截断
- [ ] #2 超密度上限时按确定性 sample_rank 截断，输出严格递增去重 Uint16Array
- [ ] #3 稀疏 Tanimoto 双指针计算结果与 Golden Fixture 完全吻合
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 补充 Full/Lite 模式、区域隔离与密度截断测试
<!-- DOD:END -->
