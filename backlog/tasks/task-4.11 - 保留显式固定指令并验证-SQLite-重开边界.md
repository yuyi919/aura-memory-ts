---
id: TASK-4.11
title: 保留显式固定指令并验证 SQLite 重开边界
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T08:37:57Z'
updated_date: '2026-12-26T08:57:16Z'
labels:
  - phase-3
  - storage
  - retention
milestone: m-0
dependencies:
  - TASK-4.1
  - TASK-8
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L40-L61
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L870-L884
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L980-L989
documentation:
  - docs/adr/0029-fact-preservation.md
  - docs/references/upstream-issues.md
parent_task_id: TASK-4
priority: high
ordinal: 60000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
对照 PR #24 复盘。记忆记录增加一个可选的布尔固定字段，显式真、假和旧记录未指定始终分开，禁止从级别推断固定状态。保留旧库读取和小范围事务升级。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 可选 pinned 仅接受明确布尔值，未知、false、true 在快照与查询中保真，衰减预演拒绝互相矛盾的固定信息。
- [x] #2 真实 SQLite 关闭后重开，旧行未指定、显式值与相邻有效期精确回读，两种检索配置与升级事务失败均有覆盖。
- [x] #3 用上游原始观察和文档指针解释更正，不增加复刻错误的运行时策略。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先验证上游重开改写、有效期漂移。通过独立契约反例锁定失败，接入 Forma 模型与内存快照，再核对 SQLite 旧库、回滚、重开和两种检索配置，不引入新依赖或持久图。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Node 26.15.0 / Chromium 156 通过 39 组事实与固定快照检查、46 组合并对照。pnpm peers check、pnpm run verify 13/13、1044 项测试及 89 文件 / 803 符号锚点通过，独立 High 复审通过。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
显式 pinned 三态贯穿记录、快照与 SQLite 事务 v3；不从等级推断。两次重开、FTS 和内存检索、浮点端点、升级失败回滚通过。独立审查发现直写和延迟取值问题，已修复并补充 getter 与延迟快照回归。
<!-- SECTION:FINAL_SUMMARY:END -->
