---
id: TASK-4.12
title: 让保守合并成为默认并保留显式 Rust 对照
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T08:38:10Z'
updated_date: '2026-12-26T08:57:17Z'
labels:
  - phase-3
  - consolidation
  - safety
milestone: m-0
dependencies:
  - TASK-4.11
  - TASK-4.8
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/consolidation.rs#L29-L167
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/graph.rs#L296-L405
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/ngram.rs#L57-L83
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L1760-L1785
documentation:
  - docs/adr/0029-fact-preservation.md
  - docs/references/upstream-issues.md
parent_task_id: TASK-4
priority: high
ordinal: 61000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
把事实保留与原版兼容分开。维护默认 safe，compat 仅用于显式对照。保留完整的 Rust 样本并防止复盘确认的误删。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 默认和显式 safe 都保留正负数、角色对调、有效期、固定状态、来源及关系不同的事实。明确且无保护信息缺口的同文重复可合并。
- [x] #2 显式 compat 与原始 Rust 逐帧零偏差。非法策略拒绝，手动合并同样不能默认绕过，原子提交、并发和失败语义保持。
- [x] #3 独立事实套件进入 verify，Node 与 Chromium 重放，样本和使用说明覆盖两种入口。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
补充原版同序双跑样本和独立业务反例，验证误合并及固定信息缺失的红灯。将策略判定放在当前图快照和原子写入之间，覆盖批量与按 ID 合并两条路径。继续验证排队、中断与事务错误。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Node 26.15.0 / Chromium 156 通过 39 组事实与固定快照检查、46 组合并对照。pnpm peers check、pnpm run verify 13/13、1044 项测试及 89 文件 / 803 符号锚点通过，独立 High 复审通过。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
默认 safe 保护正文、有效期、固定指令和现存证据，手动合并同样校验；compat 仅显式运行。补齐 consequence-unit 保护。Rust 固定顺序双跑 46 组含新增 16 组，50 个候选、35 笔成功帧，与双端逐项一致。9 组原版异常只作诊断。
<!-- SECTION:FINAL_SUMMARY:END -->
