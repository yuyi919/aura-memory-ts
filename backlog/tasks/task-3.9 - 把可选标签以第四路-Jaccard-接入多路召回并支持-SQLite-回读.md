---
id: TASK-3.9
title: 把可选标签以第四路 Jaccard 接入多路召回并支持 SQLite 回读
status: In Progress
assignee:
  - '@codex'
created_date: '2026-12-24T18:25:57Z'
updated_date: '2026-12-24T18:33:51Z'
labels:
  - phase-2
  - recall
  - storage
milestone: m-0
dependencies:
  - TASK-3.1
  - TASK-3.8
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L215-L269
documentation:
  - docs/adr/0012-tag-jaccard.md
parent_task_id: TASK-3
priority: high
type: feature
ordinal: 40000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
拆自 TASK-3.4。保留默认纯 TS BM25 和 Storage.search 的优先级。单模块 Forma 只增加一个可省略的 tags 字符串列表，支持第四路、作用域隔离和不可变快照，现有无标签调用保持原样。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 固定提交实跑标签 Jaccard 与四路等权 RRF，精确比较原始大小写匹配、去重、查询分词、平局、分数和顺序。
- [x] #2 通过 remember → recall → contextCapsule 验证标签独立命中，拒绝非法和保留标签，隔离跨域、有效时间、输入与缓存变化。
- [x] #3 SQLite 兼容旧库、事务失败回滚、重开读取、不启用标签下推。既有三路与默认行为不变。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 保存 Rust 真值、补充 ADR 并执行 verify、独立 High 审查与双平台 CI。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
以 741f0d5 分支为基线。先用上游 collect_tags、fusion_lists、rrf_fuse 和外部写入生成反例，锁定原样 key、逐词小写、无标签、同分、上限与保留值。只新增可选 tags，复用多路算法，不改默认。SQLite 首次带标签写入时在同一事务升级 v1，覆盖两连接、重启、失败回滚及损坏数据。双跑原始样本、拒绝性测试、独立消费和 High 复核后依 PR 门禁合并。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
先复现不接受标签、标签唯一命中遗漏和旧库重开丢字段。固定 739081e6 双跑 18 组查询和 10 组写入，保留全部真值。原 27 组三路也原样复现。Node 与 Chromium 对照 34 条标签和 44 条融合、5 次写入及 5 次拒绝零偏差。用 741f0d5 实际创建的 v1 文件复测，读取、无标签写入、重复 ID 报错未升级，首次有标签写入后变 v2，旧版无法重开。默认 pushdown 仅查正文。
<!-- SECTION:NOTES:END -->
