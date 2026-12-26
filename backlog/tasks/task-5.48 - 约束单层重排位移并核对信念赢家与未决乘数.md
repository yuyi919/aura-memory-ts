---
id: TASK-5.48
title: 约束单层重排位移并核对信念赢家与未决乘数
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T21:08:28Z'
updated_date: '2026-12-26T21:22:05Z'
labels:
  - phase-4
  - rerank
  - belief
  - recall
milestone: m-0
dependencies:
  - TASK-5.37
  - TASK-3.4
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L1889-L2113
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1820-L1839
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall_service.rs#L179-L199
documentation:
  - docs/adr/0078-bounded-belief-rerank.md
parent_task_id: TASK-5
priority: high
ordinal: 111000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-5.4 首步。实现信任评分后可显式预览的单页重排，按信念解析中每条记录实际归属的假设定乘数。保留 Rust 成功时的顺序、分数与报告，单列位移超限反例并保证每项位移至多两位。未接入默认召回。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 可信快照内逐项区分赢家、失利、单项和未决，严格执行 4 条、top_k 20 和非空覆盖门槛与 f32 数值。
- [x] #2 与 Rust 真实有效输出的顺序、分数、覆盖和移动报告逐项一致。原版未能收敛的案例另外归档，任意页面逐条位移不超过 2。
- [x] #3 拒绝跨域、时间或记录版本不符、歧义归属及非有限输入。保留未覆盖项且不变更原有召回默认行为。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
以固定 Rust apply_belief_rerank 导出正常和越界两类证据。复用 topHits、同域记录及已有信念校验。单域显式快照和页面按原始时点、版本核对，先跑门槛再算 f32 分和位置。穷举短排列、构造长页、正反向对照修复与得分保留，单独列出真实 Rust 越界；补 ADR、问题台账与双端独立验证。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
真实 Rust 1/4 线程，43 组 226 条普通分数、顺序、报告零偏差。6 组 91 条原版越界诊断；46,224 排列保留 13,460 种合规顺序，另外 32,764 种越界均修正。测试输入可空和数字串 lint、夹具结构问题已在未弱化校验下修正。独立 High 736d8f2 GO，Rust 重放、额外长页、非法输入、同组多成员已验证。双端 55 项累计 2346 项，verify 13/13，183 文件 3943 项，无警告，status:port 14/31/13。宿主负责授权和原证据版本一致性。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
TASK-5.48 有界信念预览完成。逐条匹配裁决和假设，新增 ADR 0078、UP-135。保留原版正常排序及 f32 分数，仅在原交换循环仍越界时按可行位置修正。延后四层编排与 Algorithm 集成。
<!-- SECTION:FINAL_SUMMARY:END -->
