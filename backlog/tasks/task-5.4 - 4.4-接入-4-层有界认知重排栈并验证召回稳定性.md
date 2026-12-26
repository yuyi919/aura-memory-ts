---
id: TASK-5.4
title: 4.4 接入 4 层有界认知重排栈并验证召回稳定性
status: Done
assignee:
  - '@codex'
created_date: '2026-12-19T21:27:58Z'
updated_date: '2026-12-26T22:02:09Z'
labels:
  - phase-4
  - rerank
  - recall
milestone: m-0
dependencies:
  - TASK-5.3
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L29
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L3733-L3784
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall_service.rs#L179-L199
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
  - docs/adr/0080-cognitive-recall-admission.md
parent_task_id: TASK-5
priority: high
ordinal: 26000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
对照 recall.rs 将 Belief (±5%) -> Concept (±4%) -> Causal (±3%) -> Policy (±2%) 四层重排接入 Algorithm Context 召回管线，严格执行 result_count>=4、top_k<=20、单条位移硬限 ±2 护栏。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 四层乘数与触发条件与 recall.rs 逐项一致
- [x] #2 任意单条记录经每层重排后的排名偏移绝不超过 ±2 位
- [x] #3 关闭全部可选重排层时与 Phase 2 基线召回结果 100% 逐项相同
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 补充 ±2 位移护栏属性测试与回归对比测试
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
按 TASK-5.48 先落信念与通用位移保护，保留真实 Rust 超限对照，普通路径逐位核对。再以独立切片核对概念、因果与策略的成员归属、阈值和冲突。最后通过 Algorithm 的可选配置按信任评分后的实际页面顺序串联四层，默认全部关闭，对比现有多路页面、关闭模式及作用域隔离，逐层验证位移与产品修正，不改公开服务签名。

接入时给现有 MultiSignalOptions 增加可选同域证据，复用 #75 与 #76 的逐层信号。普通调用未启用时严格保留 Phase 2 候选数，显式启用或既有结构化路径仅扩大一次到 min(100,2K)，守卫依旧看原 K。信任计分后重排，失利记录在截断和激活前排除。对过期、未来或版本不符证据拒绝。历史时点调用和宿主完整下推保持既有契约。用 Rust 召回管线、真实服务、向量与独立反例复验，另做 High 和两平台验证。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
真实 Rust 1/4 线程重放 36 组合规页、308 个候选及 157 条最终命中零偏差，另留 6 组证伪诊断。27 组旧页三种关闭方式一致，沿用 46,224 种排列位移属性测试。首次 High 发现同一快照的正向提示可引用被否决因果 ID 间接加权，先复现红灯，再修正并保留独立及负向提示。ce11cfa8 独立 High 复审 GO。Node 和 Chromium 各 54 项、本阶段累计 2,500 项，peers 和 verify 13/13，188 文件 4,097 项。下推宿主仍负责自身准入，未覆盖持久写回或在线更新。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
接入可选多路召回重排、当前准入与激活顺序。四层按原始 K 独立有界，关闭时保留原页。UP-135 至 UP-139 的错误行为保留原始对照，按维护者批准的产品不变量修正，详见 ADR 0078 至 0080。
<!-- SECTION:FINAL_SUMMARY:END -->
