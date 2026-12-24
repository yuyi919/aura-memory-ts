---
id: TASK-8
title: 接入 Node SQLite 持久化与 FTS5 词法下推
status: Done
assignee:
  - '@codex'
created_date: '2026-12-24T17:34:57Z'
updated_date: '2026-12-24T18:08:54Z'
labels:
  - node
  - sqlite
  - storage
milestone: m-0
dependencies:
  - TASK-3.7
documentation:
  - docs/adr/0008-lexical-default-and-storage-search.md
  - docs/adr/0009-node-sqlite-fts5.md
priority: high
type: feature
ordinal: 38000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
基于 TASK-3.7 的现有 Storage 和 Storage.search，在 Node 宿主层持久化 MemoryRecord 并支持 FTS5。仅本轮记录、事务和重启恢复。TASK-6.3 的总装、快照与浏览器持久化及其他索引保持独立。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 保持核心、契约和浏览器无 Node 内置依赖。只用 node:sqlite，支持关闭、重启、多分区同 ID 与重复写入拒绝。
- [x] #2 验证记录和索引事务一致、故障回滚与重启恢复。以安全 MATCH 和 bm25() 直接查询，先过滤作用域和时间，按合法顺序限量。
- [x] #3 同一数据比较下推、禁用下推的持久化层与内存默认路径。锁定可见性、预算和错误不回退，解释实际分差与排序差异。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 独立 High 审查、双平台 CI、PR 进度快照和用户签收。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
按 ADR 0008 先实测 FTS5、作用域统计、特殊查询字符和既有接口。先写写入、回滚、重启、禁用下推与错误不回退反例，再实现独立 Node 入口，在同一组输入比较下推与内存路径。不碰核心契约和其他索引。ADR 0009 留存权衡和验证，独立验证产物与平台边界并走独立 PR。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Linux Node 26.15、pnpm peers check、verify 13/13、98 项测试通过，含独立进程重启与 COMMIT 回滚。High 复核发现 file: URI 使写入丢失、畸形路径别名和 UTF-16 库平局顺序偏差。先锁定两项失败测试再修复，重建后独立重放三进程、300 组隔离对照和 21 题通过。禁用下推用纯 TS BM25 时 53 条分数及胶囊一致；FTS5 分数均不同，q08 截到 2 时成员改变。保留 In Progress 等双平台 CI 及用户签收。

用户已签收 PR #3（2568475）。独立 High 审查通过，Ubuntu 与 Windows 验证成功，进度快照及相对链接已复核。与另一分支组合验证 113 项通过。https://github.com/yuyi919/aura-memory-ts/actions/runs/51637696112
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
新增限域 FTS5 与 SQLite Storage，独立复审并验证回滚与重启。关闭下推时 53 个原始分数及命中顺序和 TS 回退一致。FTS5 分差与 q08 同分次序见 ADR 0009。 用户授权合并 PR #3，本任务已签收。
<!-- SECTION:FINAL_SUMMARY:END -->
