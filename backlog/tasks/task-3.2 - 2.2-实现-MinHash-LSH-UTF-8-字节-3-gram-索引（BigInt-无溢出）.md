---
id: TASK-3.2
title: 2.2 实现 MinHash LSH UTF-8 字节 3-gram 索引（BigInt 无溢出）
status: To Do
assignee: []
created_date: '2026-12-19T21:27:55Z'
updated_date: '2026-12-24T12:51:57Z'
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
- [ ] #1 使用 @aura-memory/shared 的 encodeUtf8 取得 UTF-8 字节序列，按字节切窗并用 BigInt 模运算，无 53 位精度丢失
- [ ] #2 使用固定种子确定性 PRNG 生成 128 组 (a_i, b_i)，多次重建结果 100% 一致
- [ ] #3 正确处理规范化后不足 3 字节的短文本、空文本与增删记录维护
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 补充拼写变体、多字节 UTF-8 与删除一致性测试
<!-- DOD:END -->
