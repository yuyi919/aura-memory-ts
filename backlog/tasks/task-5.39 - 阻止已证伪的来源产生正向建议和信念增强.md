---
id: TASK-5.39
title: 阻止已证伪的来源产生正向建议和信念增强
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T18:50:30Z'
updated_date: '2026-12-26T19:01:40Z'
labels:
  - phase-4
  - policy
  - maintenance
  - feedback
milestone: m-0
dependencies:
  - TASK-5.38
  - TASK-5.36
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L168-L206
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L442-L497
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L659-L682
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1882-L1960
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L382-L406
documentation:
  - docs/adr/0069-policy-verdicts.md
parent_task_id: TASK-5
priority: high
ordinal: 102000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
接续 TASK-5.3 与 5.38。同域有当前赢家判定时将其延伸到策略审计、浮现和反馈。原版对两端证伪仍可能 Recommend 且增强，原始因果和反证必须可查。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 保留可重复的原始证伪及对照样本，正常判定的策略、因果与反馈按位核对，证伪方向独立验收。
- [x] #2 策略投影可显式提供完整同域赢家判定。拒绝过期、缺失、不一致的目标和伪造已核实概念。原有未提供判定的调用继续工作。
- [x] #3 正向策略、浮现及反馈不得使用已证伪的事实或成员。保留非正向提示、负向反馈、人工撤回与原始因果观察。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
用同一真实信念、因果、策略、反馈引擎对照无证伪、任一端证伪及显式撤回。抽取域和赢家核验，检查全部赢家来源及直接边。仅拦截相关正向建议和正向反馈，保留非正向提示和审计。验证界面、错误输入、反复运行、纠错和无关组。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
上游 739081e6 固定信念时钟，1/4 线程真引擎重放 41 组、五类动作、82 个反馈目标和 158 条来源明细零偏差。UP-109/110 保留 8 组诊断。先复现任一端证伪仍稳定推荐，再验证正向提示不能压制其他风险提示。Node 和 Chromium 各 56 项，Phase 4 各 1806 项，本地 verify 13/13 共 3398 项。独立 High 补测 42 例，修正文档代码块和反馈反例的历史波动输入后复核 501ab6a Go。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
以完整同域赢家判定或记录反驳标记阻断正向行动和因果加分，保留风险提示、负向反馈和历史纠错。旧低层入口缺省判定时只能识别记录标记。
<!-- SECTION:FINAL_SUMMARY:END -->
