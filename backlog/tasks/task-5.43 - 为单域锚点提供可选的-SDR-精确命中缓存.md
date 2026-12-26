---
id: TASK-5.43
title: 为单域锚点提供可选的 SDR 精确命中缓存
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T19:57:36Z'
updated_date: '2026-12-26T20:11:18Z'
labels:
  - phase-4
  - cortex
  - sdr
milestone: m-0
dependencies:
  - TASK-5.3
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/cortex.rs#L40-L219
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L1979-L1989
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L11401-L11410
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/sdr.rs#L101-L147
documentation:
  - docs/adr/0073-scoped-reflex-cache.md
parent_task_id: TASK-5
priority: high
ordinal: 106000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
按 doc-1 SELECTIVE 覆盖 cortex.rs 的 ActiveCortex 与 ReflexPayload。保留原版有序 u32 签名，修正容量、替换和访问顺序问题。避免仅用签名授权或跨域返回其他文本。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 有序 u32 切片签名、f32 坐标与强度、u64 文档号、命中与移除操作和命中率对齐真实 Rust 输出。
- [x] #2 缓存只用于当前授权域的显式锚点。同一 SDR 的不同正文不可相互替换，输入和结果不能改写已存载荷。
- [x] #3 在一万项容量上验证批量淘汰、已命中和首次写入的确定性顺序及替换不误删。默认召回、公共存储和宿主不改。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先用固定 Rust 模块重放签名、载荷、完整操作和一万项边界。对满容量重写、零次访问、不同正文产生相同 SDR 分开记录原始诊断与 TS 安全门禁。以每域显式实例承接已授权锚点，避免后台驻留或改变默认召回。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Rust 1、4 线程 36 组零偏差，5 组上游诊断另列 UP-114 至 UP-117。Node 26 和 Chromium 156 各 49 项，Phase 4 各 2006 项。High 初审发现部分淘汰后误认唯一及返回记录继承字段，先以反例复现再修复。c2878aec 复审 GO，独立核验 999 次局部重载。pnpm peers check 与 verify 13/13、172 文件 3601 项通过。高周转存在保守未命中，需按完整快照重建。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
交付按授权域隔离的可选 ActiveCortex、原版 64 位签名、不可变载荷与确定性淘汰。容量移除或同文歧义时回到常规检索。未接入默认召回或存储。
<!-- SECTION:FINAL_SUMMARY:END -->
