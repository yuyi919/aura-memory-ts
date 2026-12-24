---
id: TASK-3.2
title: 2.2 实现 MinHash LSH UTF-8 字节 3-gram 索引（BigInt 无溢出）
status: Done
assignee:
  - '@codex'
created_date: '2026-12-19T21:27:55Z'
updated_date: '2026-12-24T17:44:20Z'
labels:
  - phase-2
  - minhash
  - lsh
milestone: m-0
dependencies:
  - TASK-2.5
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/ngram.rs#L17
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
parent_task_id: TASK-3
priority: high
ordinal: 13000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
对照 ngram.rs:L17-L342 实现 Algorithm Context 模糊 3-gram 子模块：UTF-8 字节 3-gram 提取（@aura-memory/shared 的 encodeUtf8，见 ngram.rs:L58-L84）、128 组线性哈希 (a*x + b) % (2^31-1)（BigInt 防溢出）及 LSH 桶投票相似度。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 使用 @aura-memory/shared 的 encodeUtf8 取得 UTF-8 字节序列，按字节切窗并用 BigInt 模运算，无 53 位精度丢失
- [x] #2 使用固定种子确定性 PRNG 生成 128 组 (a_i, b_i)，多次重建结果 100% 一致
- [x] #3 正确处理规范化后不足 3 字节的短文本、空文本与增删记录维护
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 补充拼写变体、多字节 UTF-8 与删除一致性测试
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
核对固定 Rust ngram.rs 和 rand 版本，先取真实真值及反例。使用上游确定性系数、字节 XXH3 和 BigInt 求模，逐项验证 MinHash、LSH 投票、维护和 UTF-8 边界。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
固定 739081e6 上游使用 rand 0.8.6 StdRng 导出 128 对系数，连跑两遍 cmp 无差异。High 独立复核 15 组、1664 个签名分量、500 次查询及 6500 次相似度，无偏差。已补显式 u64 掩码及复现命令。只允许唯一在用 ID，避免上游重复累票。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
在 packages/service-memory 增加默认 MinHash/LSH 内存索引，复用 XXH3 和共享 UTF-8，修正整句小写的 Sigma 上下文。定向 vp test ngram、tie-key、bm25 共 22 项及锚点、vp check 通过。自定义参数和离线全量配对仍未移植。
<!-- SECTION:FINAL_SUMMARY:END -->
