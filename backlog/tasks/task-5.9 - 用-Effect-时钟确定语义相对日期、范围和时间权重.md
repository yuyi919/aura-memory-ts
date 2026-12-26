---
id: TASK-5.9
title: 用 Effect 时钟确定语义相对日期、范围和时间权重
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T11:35:17Z'
updated_date: '2026-12-26T11:46:58Z'
labels:
  - phase-4
  - semantic
  - temporal
  - clock
milestone: m-0
dependencies:
  - TASK-5.8
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/temporal.rs#L20-L139
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/temporal.rs#L141-L278
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/mod.rs#L86-L101
documentation:
  - docs/adr/0039-semantic-calendar.md
  - docs/references/upstream-issues.md
parent_task_id: TASK-5
priority: high
ordinal: 72000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
完成 TASK-5.1 的 semantic/temporal.rs。固定一次注入时钟和显式业务日偏移，保留英文日期表达式、滚动区间、星期、ISO 提取及衰减边界。核验原版子串改写、重复日期、昨夜日期和随机区间。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 38 个默认模式按固定业务日解析。上周、本周、下周、月年滚动范围及星期边界与 Rust 样本逐项一致。
- [x] #2 一次 Effect Clock 采样供整次解析，默认 UTC 并可显式给出偏移。独立验证跨日、闰日、错误子串、多范围、时段语义和输入失败。
- [x] #3 ISO 日期提取及按日半衰期计算保留上游真值。极端日差、次正规值和宿主舍入差异有可重放检查。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
用固定提交仅替换读时点的副本导出兼容样本，核验替换前后源码和 f64 二次幂舍入。原始异常另存观察，TS 只做一次最长匹配并保护非时间词。跨时区双端复测和独立 High 审查，补台账与 ADR。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
单次 Effect Clock 采样，UTC 或显式业务日偏移。1/4 线程固定 Rust 57 组日期和 51 组权重零偏差，14 个异常对照与 128 次乱序实验另计。独立 High 发现水平空白重复日期和 Unicode 17 扩宽词界，先复现后修复，复审通过。Node 与 Chromium 各通过 118 项日期测试，四个宿主时区复核。双路径 2,905,112 个指数与信念 3,175,116 个输入零偏差。verify 13/13，97 文件 1790 项。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
已交付 resolveTemporal 与 temporalRecencyWeight。单次注入时钟、滚动区间与低层数值按固定源码验证。UP-029 到 UP-032 采用产品修正，语义日期按 partial/temp 计。
<!-- SECTION:FINAL_SUMMARY:END -->
