---
id: TASK-3.20
title: 为同域记忆提供只读 MinHash 近似重复对检查
status: Done
assignee:
  - '@codex'
created_date: '2026-12-24T21:01:54Z'
updated_date: '2026-12-24T21:25:50Z'
labels:
  - phase-2
  - ngram
  - recall
milestone: m-0
dependencies:
  - TASK-3.2
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/ngram.rs#L89-L154
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/ngram.rs#L192-L251
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/consolidation.rs#L25-L53
documentation:
  - docs/adr/0022-minhash-pair-inspection.md
parent_task_id: TASK-3
priority: high
type: feature
ordinal: 51000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
为后续维护提供显式、可检查的同域候选对，复用既有 128 路字节 3-gram 签名，按上游 f32 阈值逐项核对。保持默认召回和单一在用 ID 约束。只读不合并，不提前增加存储接口。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 直接从固定 Rust 导出 128 路签名配对集合、查询、成员检查与维护真值。覆盖包含阈值、相邻 f32、空集、短串、多语言和重建。
- [x] #2 在纯 TS 上复现同域匹配、原始正文并列键与可选词环，明确无序配对的展示规则。拒绝混域、重复 ID 和非法阈值。
- [x] #3 独立产物可在 Node 和浏览器读取候选，不改变记忆或执行删除。记录完整文件与参数化、随机遍历的范围。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 记录 ADR、可复现样本与限制，完成本地 verify、隔离产物验证和独立 High 复核。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先验证固定上游返回的配对集合与迭代顺序、阈值和词环边界。将对称无序关系按 UTF-8 统一展示，与候选过滤分开。增加只读单域入口及维护和负例。双端、隔离产物和独立 High 验收。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
739081e6 未修改的 NGramIndex、SynonymRing 导出 13 组，48 步维护、29 对候选和 33 条命中，双跑再加 32 轮原始输出相同。Node 26.15.0 和 Chromium 156 完整对照并回归 686 组。High 另用已有签名独立核对 78 对得分和 387 个阈值。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
新增 findSimilarMemoryPairs。对授权单域快照逐对检查，保留 f32 包含阈值和原文并列键。词环多邻居按加入顺序展开，Rust 两种实测次序分别断言。ADR 0022 记录平方级成本、满分仍有文本差异和未覆盖的参数。pnpm peers check、verify 13/13、778 项及独立 High 复核通过。无实际合并或写入。
<!-- SECTION:FINAL_SUMMARY:END -->
