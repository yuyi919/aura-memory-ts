---
id: TASK-3.22
title: 对齐记录创建与激活时钟在半开窗口和等号处的浮点秒值
status: Done
assignee:
  - '@codex'
created_date: '2026-12-24T21:36:47Z'
updated_date: '2026-12-26T06:28:21Z'
labels:
  - phase-2
  - recall
  - regression
milestone: m-0
dependencies:
  - TASK-3.13
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L214-L230
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L327-L356
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L3343-L3364
documentation:
  - docs/adr/0016-temporal-recall.md
parent_task_id: TASK-3
priority: high
type: bug
ordinal: 53000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
阶段 High 找到 1118ms 及 1128ms 相反方向的创建时点偏移。对照原始 Rust 时钟，将记录时间、结构化当前时点与激活时点对齐 std::time::Duration::as_secs_f64，并保留原始毫秒的字符串时间戳。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 在未改动的固定 Rust 检索上重放精确创建时刻、相邻时刻与直接除法对照，双向反例先红后绿。
- [x] #2 创建、激活、结构化当前查询和会话使用一致的秒换算。写入盖章沿用原始毫秒，读写与业务、系统时态语义不变。
- [x] #3 复测时态、来源评分、会话过期与双端真实样本并请阶段 High 核查。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 更新时态 ADR 与真实导出说明，运行本地 verify、隔离包与独立 High 复核。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
用 Duration 构造确定性时间戳，在原始存储初始化记录后经公开 Aura 查询核实等号和相邻值。验证时间戳、命中及激活前后，提取共用纯函数，确保原毫秒不经秒转换后再生成日期。保留失败证据和限制。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
修复前 13 组固定时钟实跑有 6 组失败。1118 ms 漏掉精确创建时点，1128 ms 在 1.128 秒提前命中。只在临时归档替换时钟导入，保留 Rust 原始时间转换、写入、排序和激活。两个反例写入 CognitiveStore 再打开时浮点秒末位会改变，已单独断言，与内存查询期望分开。修复后双跑字节相同，Node 26.15 与 Chromium 156 各对齐 13 组、117 次查询及状态。聚焦 386 项，整仓 verify 13/13、816 项，peers 无问题。

独立 High 在隔离副本重建时钟夹具，复现修复前 6 红与修复后 379 项通过。另测 80,000 个固定毫秒输入，旧换算有 634 处偏差，分段换算与 Rust 逐项相等，无阻塞。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
将系统创建、激活、结构化查询、时效和会话的秒换算统一到 Rust Duration 语义，写入字符串只读原始毫秒。13 组新真值严格对齐，未改 SQLite、公开接口或上游源码。
<!-- SECTION:FINAL_SUMMARY:END -->
