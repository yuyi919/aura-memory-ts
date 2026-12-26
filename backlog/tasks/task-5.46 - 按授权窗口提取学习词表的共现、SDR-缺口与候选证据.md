---
id: TASK-5.46
title: 按授权窗口提取学习词表的共现、SDR 缺口与候选证据
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T20:42:22Z'
updated_date: '2026-12-26T20:51:26Z'
labels:
  - phase-4
  - learner
  - sdr
  - cooccurrence
milestone: m-0
dependencies:
  - TASK-5.45
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L235-L369
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L498-L526
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L560-L782
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/sdr.rs#L217-L245
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/storage.rs#L241-L254
documentation:
  - docs/adr/0076-learning-gap-evidence.md
parent_task_id: TASK-5
priority: high
ordinal: 109000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
按 doc-1 中 learner.rs 的可选批学习范围，复用低层 SDR、f32 对数与时间边界，输出可检查的候选和真实来源。仅预览，不自动修改单域词表或召回。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 以真实 Rust 运行结果核对常规计数、方向、提词、SDR 和候选置信度位型，异常分类单列。
- [x] #2 候选可追溯到域内有效的记录对与信号。可复现容量、越域、空向量和互斥候选处理，不向默认召回或词表写入。
- [x] #3 限定每条时间邻居、每组 DNA、每次消费缺口和两侧词数，乱序及同分输入得到相同结果。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
固定 Rust 公开 run_cycle 和空白临时存储重放。核对相邻链路、DNA 分组、时间窗、SDR Tanimoto、词频和 IDF 加权。将 51 个邻居、伪来源、空向量、重复链和冲突等反例从常规结果中分离。限制每条记录的比较数及缺口消费数量，以单域输入和确定性输出验收。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
真实 Rust 1、4 线程三份 JSON 逐字节一致。51 组常规对齐，64 组来源修正的数值对照、10 组原始诊断与 2 批随机争用另列 UP-126 至 UP-130。High 54b859fe GO，80 个独立全对枚举窗口中 45742 个缺口与 21540 个入选对一致。千条同时间压力与倒序一致。先由索引门禁检出未登记的 5 项，补齐后通过。Node、Chromium 各 133 项、Phase 4 各 2246 项，pnpm peers check、verify 13/13、179 文件 3841 项。冲突只覆盖已检查部分，语义需要人工批准。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
实现授权快照下的共现和低 SDR 相似度发现、来源与 f32 候选，稳定输出最多 500 个缺口并区分冲突。保留纯预览，归并单独验证。
<!-- SECTION:FINAL_SUMMARY:END -->
