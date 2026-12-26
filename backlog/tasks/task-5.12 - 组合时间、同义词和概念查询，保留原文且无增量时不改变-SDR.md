---
id: TASK-5.12
title: 组合时间、同义词和概念查询，保留原文且无增量时不改变 SDR
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T12:13:53Z'
updated_date: '2026-12-26T12:23:25Z'
labels:
  - phase-4
  - semantic
  - query
  - sdr
milestone: m-0
dependencies:
  - TASK-5.9
  - TASK-5.10
  - TASK-5.11
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/mod.rs#L24-L74
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/mod.rs#L78-L149
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/synonym.rs#L190-L213
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/concepts.rs#L263-L284
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/sdr.rs#L293-L492
documentation:
  - docs/adr/0042-semantic-query.md
  - docs/references/upstream-issues.md
parent_task_id: TASK-5
priority: high
ordinal: 75000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
完成 TASK-5.1 的 semantic/mod.rs 统一入口。验证原版将原文拼接三遍产生虚假 n-gram 的问题。保留解析文本，按同义词再上位词的顺序追加不同的扩展项，不改动默认召回。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 配置默认启用三项，时间先解析，同义词每词最多 5 个、概念向上最多 3 跳且均可独立控制，支持实例追加词对和概念边。
- [x] #2 原版可比样本零偏差。原文、解析后文本、扩展词有明确边界，不重复注入原文，对无新增项的输入保持解析文本的 SDR。
- [x] #3 不修改已有召回或索引。公开入口只读计算，非法配置或时间输入明确失败，实例互不污染。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
固定日期与配置，调用上游 SemanticEnhancer 公开函数对照。独立留存回声反例和真实 SDR 结果，确认无扩展的检索特征不变。使用 Effect Clock 与已有原语，不做隐式二次扩展。双端和完整 verify 后独立 High 复审。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
固定上游仅替换日期读取，双跑一致。8 条正常样本零偏差，14 条 UP-036 反例验证原始 SDR 数量、相似度位值和独立增量规则。修复初版将非配置容器当空选项的问题。412 词头的 9,888 次组合与独立闭包一致。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
提供显式 SemanticEnhancer，保持原文不重复注入，时间、词表和概念配额均可控。40 记录的 21 条查询中三路融合 q07 改善、q18 回退，首位直答保持 17。默认召回未更改。本地 verify、Node 与 Chromium 各 292 项语义与概念测试和独立 High 审查通过。
<!-- SECTION:FINAL_SUMMARY:END -->
