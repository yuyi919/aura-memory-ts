---
id: TASK-5.51
title: 限制同域信念聚类的倒排扫描并保留跨块桥接
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T22:22:25Z'
updated_date: '2026-12-26T22:34:39Z'
labels:
  - phase-4
  - maintenance
  - belief
  - performance
milestone: m-0
dependencies:
  - TASK-5.35
  - TASK-5.42
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L866-L1056
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1437-L1477
documentation:
  - docs/adr/0082-bounded-claim-postings.md
parent_task_id: TASK-5
priority: high
ordinal: 114000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
阶段预审发现同标签桶的前八条各自独立时，后续近似记录会在共享位上反复访问每个先前成员。4096 分块只限制内存，不能限制总工作量。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 真实上游分组和阈值样本、跨块桥与非代表桥零偏差
- [x] #2 千条近似正文前插八条异质记录时，不再因前缀耗尽代表名额而逐对全扫
- [x] #3 高重叠反例触发明确工作量保护，不截断正确分量或返回部分结果
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
重放上游真实 SDR 分簇，先锁定不相交前缀、迟到的高相似组、异组非代表成员和跨块桥接。维护一组能替换的代表，只合并已证实连通的候选；对剩余精确倒排扫描按输入设置可复核的工作上限。维持 f32 阈值、完整分组与确定性，超限整批失败。保留原始观测、ADR、双端与 High 复核。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
前八条干扰时旧 TS 1,024 条数据产生 168,572,412 次倒排访问。轮换八个代表仍挡不住九组交替输入，已改为按位预连接，同批降至 224 次倒排访问，另计编码和预连接。Rust 1/4 线程重放 24 组正文、2 组跨块临界桥和 3 组开销观察，原有正文和 129 批向量一并通过。另验 4,096 轮穷举、3,072 条公开拒绝。按 High 建议补跨块反例，能拦截人为漏查。a51e9647 复审 GO。Node 与 Chromium 各 33 项，累计各 2,578 项。peers 与 verify 13/13，190 文件 4,175 项。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
同域信念组用共享位的最近成员证明已有连通，再在预算内精确核对不同分量。保留 f32 门槛和所有非代表成员、跨块桥，超限整批失败。
<!-- SECTION:FINAL_SUMMARY:END -->
