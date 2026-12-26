---
id: TASK-4.14
title: 在现有 LLM 轴提供离线陈述确定性判别与可替换规则回退
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T09:25:54Z'
updated_date: '2026-12-26T09:38:49Z'
labels:
  - phase-3
  - certainty
  - classification
milestone: m-0
dependencies:
  - TASK-4.13
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/certainty.rs#L16-L308
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L6082-L6095
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L6196-L6207
documentation:
  - docs/adr/0031-explicit-claim-classification.md
parent_task_id: TASK-4
priority: high
ordinal: 63000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-4.2 的第二个切片。对齐 certainty.rs 的格式解析、Unicode 规范化、传闻优先级、第一人称、身份与系数。RuleClaimClassifierLayer 离线可用，按显式请求调用，支持替换和无结果时的规则回退。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Rust 分级、来源影响、系数、身份与分类名称解析逐项对照，通过英语和乌克兰语 Unicode 词边界、组合符、撇号和传闻优先级反例。
- [x] #2 默认离线规则、可替换 mock 与无结果回退通过，旧 embed-only Layer 保持兼容，不向宿主自动传送正文，不改写记忆。
- [x] #3 独立验证非法结果、失败和中断边界，契约与作用范围有 ADR、包级用法和隔离消费方验证。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先取上游双跑样本和多语言边界反例，复核现有 LLM.embed 契约。沿用单个 LLM 标识，以向后兼容的可选能力提供判断，不在记忆写入时自动调用。测试 mock、无结果、异常、取消和旧适配器，再核对双端输出与 ADR。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Rust 1.100.1 在固定提交按 1/4 线程双跑且与夹具逐字节一致。Node 26 与 Chromium 156 均通过 242 条分类及 16 条名称解析，6 项业务测试另计。UP-011 五次真实写入仅诊断，默认规则关闭，显式开启会把翻译请求误升至 Identity。原始判别保留，TS 不触发晋升。

首次 High 审查 No-Go。实证假 None 可蒙混回退，JS 裸 Option 使 Fiber 把合成正文写到 Cause。两组测试均先红后绿，检查 Effect 返回与 Option 原型/自有值，增加实际打包 JS 负例。业务测试现共 8 项。

High 复审 7fea279 通过，无遗留阻断。独立复核 32,000 组组合与命名分类、15 类坏输出和外部取消。pnpm peers check 与 verify 13/13 通过，79 文件 1398 项，隔离 ESM、声明与浏览器打包通过。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
沿用公开 LLM 和旧 embed 契约，按显式请求提供可切换的规则分类。258 组 Rust 零偏差，8 项业务用例，5 组身份晋升观察单列。ADR 0031 与 UP-011 约束身份短语仅为提示，不自动修改记录或信任。
<!-- SECTION:FINAL_SUMMARY:END -->
