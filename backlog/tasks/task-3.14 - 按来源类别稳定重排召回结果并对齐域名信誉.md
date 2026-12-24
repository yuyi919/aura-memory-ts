---
id: TASK-3.14
title: 按来源类别稳定重排召回结果并对齐域名信誉
status: Done
assignee:
  - '@codex'
created_date: '2026-12-24T19:47:15Z'
updated_date: '2026-12-24T19:59:43Z'
labels:
  - phase-2
  - recall
  - credibility
milestone: m-0
dependencies:
  - TASK-3.13
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/credibility.rs#L11-L339
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L3002-L3047
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/consequence.rs#L22-L39
documentation:
  - docs/adr/0017-provenance-credibility.md
parent_task_id: TASK-3
priority: high
type: feature
ordinal: 45000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
承接 TASK-3.4 的 credibility.rs。独立保留域名评分和来源分类，按真实 recall_provenance_ranked 的后处理顺序，在同域、已排名的候选页上重排，保留基准分、调整分和来源类别。沿用本地记忆包和既有查询，保持默认排名、存储与写入保护。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 与固定 Rust 的 SourceCredibility 默认表、域识别、精确覆盖、移除、父域回退及分数边界逐项对照。
- [x] #2 严格对齐结构化来源的 ASCII 与 Unicode 分隔、记录标签和来源类型优先级、直接后果与模型生成冲突，以及 f32 调整和稳定平分次序。
- [x] #3 端到端验证可信宿主提供的证据按域和 ID 隔离、外部写入保护、缺省行为、原始顺序及输入不被更改。普通召回、时态查询与下推契约不变。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 记录 ADR、可复现样本与限制，完成本地 verify、隔离产物验证和独立 High 复核。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
用固定 Rust 的公开函数直接导出处置前后对照，先锁定域、结构化标记和近似平分的反例。单独核对 Aura 的重排位置，不把域名分数再乘到召回上。保留现有三轴，提供显式、可撤销的纯 TS 后处理，单独验证优先级和排序。核对严格类型、隔离打包、浏览器回放、原有回归与独立 High。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
实跑发现上游 aura.rs:L3725-L3789 的结构化入口先扩大到 min(2K,100)，不同于 TIME 和 raw 的 K。保留真实 K=3 分数反例，增加现有内存装配的可选 recallProvenanceRanked，取当前时点先收集再截为 K，按原页激活，随后按来源类型稳定重排。独立页面函数保留只读用法。保持旧入口、存储与公开写入不变，本轮不启用信念等四层重排。

Rust 739081e6 双跑的 63 组域名、分类、数值样本与 8 组公开结构化页面在 Node 26.15.0 和 Chromium 156 均逐项相等。对照包含 5 次真实后果采集，TS 直接导入其受信存储结果。固定 2K 窗口、调整前激活前十与平分顺序。独立 High 确认来源预配置须先占用可信 ID，已补文档与覆盖保护测试。13/13 验证、401 项测试及隔离产物通过。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
实现 SourceCredibility、只读页面重排与时态内存的 recallProvenanceRanked。保留原有查询和公开写入的限制。credibility.rs 对齐。暂未加入缓存、会话、后果采集或完整认知重排。
<!-- SECTION:FINAL_SUMMARY:END -->
