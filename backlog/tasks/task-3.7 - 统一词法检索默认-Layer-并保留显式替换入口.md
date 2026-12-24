---
id: TASK-3.7
title: 统一词法检索默认 Layer 并保留显式替换入口
status: Done
assignee:
  - '@codex'
created_date: '2026-12-24T16:46:54Z'
updated_date: '2026-12-24T17:33:07Z'
labels:
  - phase-2
  - lexical
  - decision
milestone: m-0
dependencies:
  - TASK-3.6
references:
  - https://github.com/yuyi919/aura-memory-ts/pull/2
documentation:
  - docs/adr/0007-memory-slice-runtime.md
  - docs/adr/0008-lexical-default-and-storage-search.md
  - packages/service-memory/README.md
  - fixtures/evaluation/README.md
parent_task_id: TASK-3
priority: high
type: enhancement
ordinal: 37000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
根据多文档评测和上游一致性确定无参默认，统一常规回归、公开运行时与宿主示例的实现。另一种实现可显式组合。新 ADR 记录候选、取舍、实证及回退条件，提交新 PR 等待签收。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 基于冻结的对照和可复现证据明确选择。核对上游兼容、行为差异、质量与成本，记录放弃的方案及边界。
- [x] #2 默认客户端、Effect 入口和常规回归指向同一实现，保留另一路和原始 Rust 验证，提供迁移示例。
- [x] #3 公开产物和浏览器行为已验证，文档与任务同步，PR 顶部附进度快照。
- [x] #4 召回和胶囊经同一查询契约，替身验证支持下推时绕开全读和内存打分，未支持时走核心默认。记录 Node 持久化后续选项，本轮不实现 SQLite。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 独立 High 复核和双平台 CI 通过，等待用户签收后合并。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
以 TASK-3.6 的冻结评测和固定 Rust 真值作选择依据。先锁无参客户端与直接 Effect 的原始排名反例，再统一核心默认并保留显式 MiniSearch。把词法查询作为存储提供的可选能力，由 Layer 选择直接返回命中或调用内存算法，同一入口供召回和胶囊复用。用无全读接口和失败桩验证零命中、异常、越界、排序与预算。ADR 0008 记录选项、迁移和后续持久化边界。复跑生成、独立消费、Chromium、评测、verify、peers check 和独立 High 审查，按任务提交并发起带快照的 PR，待用户签收。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
用户补充渐进路线。优先统一纯 TS BM25，MiniSearch 显式可选。未来 Node 持久化阶段再考虑内置 node:sqlite 与 FTS5。

无参客户端、MemoryLive 和 LexicalAlgorithm 统一使用纯 TS BM25。MiniSearchMemory 保留旧分数与排序。将 Forma 召回换为完整词法查询，Storage 可提供 save + search 或原有 save + read，前者不需要读取所有记录。零命中、错误和非法页均不回退。ADR 0008 说明开启条件、旧代码迁移和未来 FTS5 分数方向。

切换前 9 个反例失败，包括原始样本顺序反转、无 read 的存储不可用。修复后另锁定适配器改写查询、字段读取异常和行数变化。独立 High 在重建产物上复测通过。pnpm run verify 12/12（20 文件、84 项），pnpm peers check、Forma 生成校验及 demo 通过。Chromium 156 与 Node 26 实跑 41 组原始查询精确对齐，21 个多文档查询两适配器的各自命中及胶囊 ID 跨端一致。未实现生产存储与中文分词。

PR #2 首版 79f0e57 顶部与 pnpm --silent run status:port 逐字一致，GitHub 渲染的 6 个仓库链接已核对。PR 运行 51631931302 与推送运行 51631836604 的 Ubuntu、Windows 均绿。最终独立 High 复核无阻塞项，已澄清适配器应返回 Effect，增加直接返回数组的类型反例。末次本地 verify 12/12、84 项通过。最终检查以 PR 最新提交为准，保留 In Progress 等待用户签收和合并。

用户已签收 PR #2 并同意合并。ad9a5af 的 PR 验证 51632202150 与分支验证 51632194833 在 Ubuntu、Windows 均通过，六个仓库链接和自动进度快照已核对。随 PR 一并关闭本任务，后续持久化和内存多路召回各走独立分支。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
已签收纯 TS BM25 默认与显式 MiniSearch 适配器、存储直接查询及未提供时的内存回退。ADR 0008 记录边界和取舍。无公共契约变更需求遗留给本任务。
<!-- SECTION:FINAL_SUMMARY:END -->
